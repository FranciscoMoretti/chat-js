import type {
  LanguageModelV4,
  LanguageModelV4GenerateResult,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { APICallError } from "@ai-sdk/provider";
import { generateText, Output, streamText } from "ai";
import { textCompaction } from "eve/internal";
import { testDynamicContext } from "../../tests/helpers/eve-dynamic-context";
import { expect, it, vi } from "vitest";
import { z } from "zod";

import { modelReceiptCost, wrapEveModel } from "./model-ledger";
import type { ModelLedger } from "./model-ledger";

const logError = vi.hoisted(() => vi.fn());
vi.mock("../logger", () => ({
  createModuleLogger: () => ({ error: logError }),
}));

const scope = { ownerId: "owner", sessionId: "session", turnId: "turn_1" };
const result: LanguageModelV4GenerateResult = {
  content: [{ text: "invalid JSON", type: "text" }],
  finishReason: { raw: "stop", unified: "stop" },
  providerMetadata: { gateway: { cost: "0.012", generationId: "generation" } },
  usage: {
    inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 10, total: 10 },
    outputTokens: { reasoning: 0, text: 2, total: 2 },
  },
  warnings: [],
};
const ledger = (): ModelLedger => ({
  authorize: vi.fn(async () => {
    await Promise.resolve();
  }),
  begin: vi.fn(async () => {
    /* Durable intent mock */
    await Promise.resolve();
  }),
  finish: vi.fn(async () => {
    /* Durable receipt mock */
    await Promise.resolve();
  }),
});
const model = (
  generate = vi.fn(async () => await Promise.resolve(result))
): LanguageModelV4 => ({
  doGenerate: generate,
  doStream: async () => await Promise.reject(new Error("Unexpected stream")),
  modelId: "mock",
  provider: "mock",
  specificationVersion: "v4",
  supportedUrls: {},
});

it("records cost before structured-output validation rejects a paid response", async () => {
  const store = ledger();
  const wrapped = wrapEveModel(model(), scope, store);
  const schema = z.object({ answer: z.string() });
  const generation = generateText({
    maxRetries: 0,
    model: wrapped,
    output: Output.object({ schema }),
    prompt: "mock",
  });
  await expect(generation).rejects.toThrow();
  expect(store.begin).toHaveBeenCalledOnce();
  expect(store.finish).toHaveBeenCalledWith(
    expect.objectContaining(scope),
    result
  );
});

it("attributes an Eve summary on a reused turn wrapper to maintenance", async () => {
  const store = ledger();
  // Run the installed EVE compaction engine so editing either its request
  // envelope or the ledger's classifier can break the contract test.
  const provider = {
    ...model(),
    doStream: async () =>
      await Promise.resolve({
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            controller.enqueue({ type: "text-start", id: "summary" });
            controller.enqueue({
              type: "text-delta",
              id: "summary",
              delta: "Completed the first step.",
            });
            controller.enqueue({ type: "text-end", id: "summary" });
            controller.enqueue({
              type: "finish",
              finishReason: result.finishReason,
              usage: result.usage,
              providerMetadata: result.providerMetadata,
            });
            controller.close();
          },
        }),
      }),
  };
  const wrapped = wrapEveModel(provider, scope, store);
  const prompts: string[] = [];
  const compact = textCompaction().layers[0]?.compact;
  if (!compact) {
    throw new Error("Missing EVE text compaction layer");
  }
  await compact(
    {
      ...testDynamicContext(),
      input: "",
      getInstructions: async () => await Promise.resolve([]),
      getPromptMessages: vi.fn().mockResolvedValue(undefined),
      getTools: async () => await Promise.resolve({}),
      getTasks: vi.fn().mockResolvedValue(undefined),
      getHistory: async () =>
        await Promise.resolve([
          {
            kind: "user" as const,
            role: "user" as const,
            content: "Summarize this fixture's progress.",
          },
        ]),
      requested: true,
      overflow: false,
      tokens: 100,
      fixedTokens: 0,
      session: {
        id: scope.sessionId,
        auth: { current: null, initiator: null },
      },
      model: {
        provider: wrapped.provider,
        id: wrapped.modelId,
        contextWindowTokens: 8192,
      },
      estimate: (messages) => messages.length * 100,
      abortSignal: new AbortController().signal,
      call: async ({ messages, instructions }) => {
        const system = z.string().parse(instructions);
        prompts.push(system);
        const summary = streamText({
          instructions: system,
          messages: messages.map((message) => ({
            role: "user",
            content: z.string().parse(message.content),
          })),
          model: wrapped,
        });
        return {
          messages: [],
          text: await summary.text,
          finishReason: await summary.finishReason,
        };
      },
    },
    vi.fn().mockResolvedValue(undefined)
  );
  expect(prompts).toHaveLength(1);
  const [prompt] = prompts;
  await wrapped.doGenerate({
    prompt: [{ role: "user", content: [{ type: "text", text: prompt }] }],
  });
  expect(store.begin).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      ownerId: scope.ownerId,
      sessionId: scope.sessionId,
      turnId: undefined,
    })
  );
  expect(store.begin).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining(scope)
  );
});

it("continues once when intent persistence fails", async () => {
  const store = ledger();
  const generate = vi.fn(async () => await Promise.resolve(result));
  vi.mocked(store.begin).mockRejectedValue(new Error("storage unavailable"));
  await expect(
    wrapEveModel(model(generate), scope, store).doGenerate({ prompt: [] })
  ).resolves.toEqual(result);
  expect(generate).toHaveBeenCalledOnce();
  expect(store.finish).toHaveBeenCalledOnce();
});

it("preserves ownership failures before provider execution", async () => {
  const store = ledger();
  const denied = new Error("owner mismatch");
  vi.mocked(store.authorize).mockRejectedValue(denied);
  const generate = vi.fn(async () => await Promise.resolve(result));
  await expect(
    wrapEveModel(model(generate), scope, store).doGenerate({ prompt: [] })
  ).rejects.toBe(denied);
  expect(store.begin).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
});

it("logs missing cost without inventing a zero receipt or exposing provider data", async () => {
  logError.mockClear();
  const store = ledger();
  const unpriced = {
    ...result,
    providerMetadata: { private: { secret: "never-log-me" } },
  };
  const generate = vi.fn(async () => await Promise.resolve(unpriced));
  const wrapped = wrapEveModel(model(generate), scope, store);
  await wrapped.doGenerate({ prompt: [] });
  await wrapped.doGenerate({ prompt: [] });
  expect(generate).toHaveBeenCalledTimes(2);
  expect(store.finish).toHaveBeenCalledWith(
    expect.objectContaining(scope),
    unpriced
  );
  expect(logError).toHaveBeenCalledWith(
    expect.objectContaining({ ...scope, stage: "missing-cost" }),
    "Eve accounting requires review"
  );
  expect(JSON.stringify(logError.mock.calls)).not.toContain("never-log-me");
});

it("preserves provider rejection even when intent storage also fails", async () => {
  const store = ledger();
  vi.mocked(store.begin).mockRejectedValue(new Error("storage"));
  const failure = new Error("provider business failure");
  const generate = vi
    .fn(async () => await Promise.resolve(result))
    .mockRejectedValue(failure);
  await expect(
    wrapEveModel(model(generate), scope, store).doGenerate({ prompt: [] })
  ).rejects.toBe(failure);
  expect(generate).toHaveBeenCalledOnce();
  expect(store.finish).not.toHaveBeenCalled();
});

it("gives retries distinct intents and does not fabricate a zero-cost receipt for failures", async () => {
  const store = ledger();
  const generate = vi
    .fn(async () => await Promise.resolve(result))
    .mockRejectedValueOnce(
      new APICallError({
        isRetryable: true,
        message: "retry",
        requestBodyValues: {},
        statusCode: 503,
        url: "mock://provider",
      })
    );
  await generateText({
    maxRetries: 1,
    model: wrapEveModel(model(generate), scope, store),
    prompt: "mock",
  });
  const attempts = vi
    .mocked(store.begin)
    .mock.calls.map(([attempt]) => attempt.eventId);
  expect(new Set(attempts).size).toBe(2);
  expect(store.finish).toHaveBeenCalledOnce();
});

it("preserves pull-driven streaming, request data, signal and cancellation without eager draining", async () => {
  const store = ledger();
  const pull = vi.fn();
  const cancel = vi.fn();
  const { signal } = new AbortController();
  const provider: LanguageModelV4 = {
    ...model(),
    doStream: async (params) => {
      expect(params.abortSignal).toBe(signal);
      return await Promise.resolve({
        request: { body: "request" },
        response: { headers: { kept: "yes" } },
        stream: new ReadableStream<LanguageModelV4StreamPart>(
          {
            cancel,
            pull(controller) {
              pull();
              controller.enqueue({ type: "stream-start", warnings: [] });
            },
          },
          { highWaterMark: 0 }
        ),
      });
    },
  };
  const streamed = await wrapEveModel(provider, scope, store).doStream({
    abortSignal: signal,
    prompt: [],
  });
  expect(streamed.request?.body).toBe("request");
  expect(streamed.response?.headers).toEqual({ kept: "yes" });
  expect(pull).not.toHaveBeenCalled();
  const reader = streamed.stream.getReader();
  await reader.read();
  expect(pull).toHaveBeenCalledOnce();
  await reader.cancel("cancelled");
  expect(cancel).toHaveBeenCalledWith("cancelled");
  expect(store.begin).toHaveBeenCalledOnce();
  expect(store.finish).not.toHaveBeenCalled();
});

it("persists stream finish before exposing it, including empty summaries", async () => {
  const store = ledger();
  const receiptWrite = Promise.withResolvers<boolean>();
  vi.mocked(store.finish).mockImplementation(async () => {
    await receiptWrite.promise;
  });
  const finish: LanguageModelV4StreamPart = {
    finishReason: result.finishReason,
    providerMetadata: result.providerMetadata,
    type: "finish",
    usage: result.usage,
  };
  const provider: LanguageModelV4 = {
    ...model(),
    doStream: async () =>
      await Promise.resolve({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue(finish);
            controller.close();
          },
        }),
      }),
  };
  const streamed = await wrapEveModel(provider, scope, store).doStream({
    prompt: [],
  });
  const reader = streamed.stream.getReader();
  const delivered = vi.fn();
  const read = (async (): Promise<
    ReadableStreamReadResult<LanguageModelV4StreamPart>
  > => {
    const part = await reader.read();
    delivered();
    return part;
  })();
  await vi.waitFor(() => {
    expect(store.finish).toHaveBeenCalledOnce();
  });
  expect(delivered).not.toHaveBeenCalled();
  receiptWrite.resolve(true);
  const received = await read;
  expect(received.value).toEqual(finish);
  await reader.read();
});

it("leaves an intent unresolved on stream errors and rejected receipt writes", async () => {
  const store = ledger();
  const failure = new Error("lost stream");
  const provider: LanguageModelV4 = {
    ...model(),
    doStream: async () =>
      await Promise.resolve({
        stream: new ReadableStream({
          start(controller) {
            controller.error(failure);
          },
        }),
      }),
  };
  const streamed = await wrapEveModel(provider, scope, store).doStream({
    prompt: [],
  });
  await expect(streamed.stream.getReader().read()).rejects.toBe(failure);
  expect(store.finish).not.toHaveBeenCalled();
  vi.mocked(store.finish).mockRejectedValue(new Error("lost receipt"));
  await expect(
    wrapEveModel(model(), scope, store).doGenerate({ prompt: [] })
  ).resolves.toEqual(result);
  expect(store.begin).toHaveBeenCalledTimes(2);
});

it("rejects duplicate wrapper installation", () => {
  const store = ledger();
  const wrapped = wrapEveModel(model(), scope, store);
  expect(() => wrapEveModel(wrapped, scope, store)).toThrow("exactly one");
});

it.each(["", " ", "bad", -1, "-1", Number.POSITIVE_INFINITY])(
  "keeps invalid cost %s unknown",
  (cost) => {
    expect(
      modelReceiptCost({ ...result, providerMetadata: { gateway: { cost } } })
    ).toBeUndefined();
  }
);

it("distinguishes known zero from missing cost", () => {
  expect(
    modelReceiptCost({
      ...result,
      providerMetadata: { gateway: { cost: "0" } },
    })
  ).toBe(0);
  expect(modelReceiptCost({ usage: result.usage })).toBeUndefined();
});

it("retains response identifiers when a stream ends before its finish receipt", async () => {
  const store = {
    ...ledger(),
    observe: vi.fn(async () => {
      await Promise.resolve();
    }),
  };
  const response = {
    type: "response-metadata" as const,
    id: "early-id",
    modelId: "provider-model",
  };
  const stream = new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      controller.enqueue(response);
      controller.close();
    },
  });
  const wrapped = wrapEveModel(
    {
      ...model(),
      doStream: async () =>
        await Promise.resolve(await Promise.resolve({ stream })),
    },
    scope,
    store
  );
  const streamed = await wrapped.doStream({ prompt: [] });
  const reader = streamed.stream.getReader();
  expect(await reader.read()).toEqual({ done: false, value: response });
  expect(store.observe).toHaveBeenCalledWith(expect.objectContaining(scope), {
    id: response.id,
    modelId: response.modelId,
  });
  const end = await reader.read();
  expect(end.done).toBe(true);
  expect(store.finish).not.toHaveBeenCalled();
});

it("persists generated response identifiers and cost in one receipt write", async () => {
  const store = { ...ledger(), observe: vi.fn() };
  const response = {
    id: "generated-id",
    timestamp: new Date(),
    modelId: "mock",
  };
  const generated = {
    ...result,
    response: { ...response, body: { private: true } },
  };
  const generate = vi.fn(async () => await Promise.resolve(generated));
  await wrapEveModel(model(generate), scope, store).doGenerate({ prompt: [] });
  expect(store.observe).not.toHaveBeenCalled();
  expect(store.finish).toHaveBeenCalledWith(expect.objectContaining(scope), {
    ...result,
    response,
  });
});

it.each([false, true])(
  "delivers stream completion after metadata failure, receipt failure=%s",
  async (receiptFailure) => {
    const store = {
      ...ledger(),
      observe: vi
        .fn()
        .mockRejectedValue(new Error("transient storage failure")),
    };
    if (receiptFailure) {
      vi.mocked(store.finish).mockRejectedValue(
        new Error("receipt unavailable")
      );
    }
    const response = {
      id: "stream-id",
      modelId: "mock",
      timestamp: new Date(),
    };
    const finish: LanguageModelV4StreamPart = {
      type: "finish",
      finishReason: result.finishReason,
      usage: result.usage,
      providerMetadata: result.providerMetadata,
    };
    const provider: LanguageModelV4 = {
      ...model(),
      doStream: async () =>
        await Promise.resolve({
          stream: new ReadableStream<LanguageModelV4StreamPart>({
            start(controller) {
              controller.enqueue({ ...response, type: "response-metadata" });
              controller.enqueue(finish);
              controller.close();
            },
          }),
        }),
    };
    const streamed = await wrapEveModel(provider, scope, store).doStream({
      prompt: [],
    });
    const reader = streamed.stream.getReader();
    await reader.read();
    expect(await reader.read()).toEqual({ done: false, value: finish });
    expect(store.finish).toHaveBeenCalledWith(expect.objectContaining(scope), {
      ...finish,
      response,
    });
    const end = await reader.read();
    expect(end.done).toBe(true);
  }
);

it.each(["finish", "error", "abort"] as const)(
  "preserves accounting through the SDK streamText %s path",
  async (outcome) => {
    logError.mockClear();
    const store = ledger();
    const abort = new AbortController();
    const failure = new Error("provider stream failed");
    const provider: LanguageModelV4 = {
      ...model(),
      doStream: async ({ abortSignal }) =>
        await Promise.resolve({
          stream: new ReadableStream<LanguageModelV4StreamPart>({
            start(controller) {
              controller.enqueue({ type: "stream-start", warnings: [] });
              controller.enqueue({ type: "text-start", id: "text" });
              controller.enqueue({
                type: "text-delta",
                id: "text",
                delta: "hello",
              });
              if (outcome === "abort") {
                abortSignal?.addEventListener(
                  "abort",
                  () => {
                    controller.error(abortSignal.reason);
                  },
                  { once: true }
                );
                return;
              }
              controller.enqueue({ type: "text-end", id: "text" });
              if (outcome === "error") {
                controller.enqueue({ type: "error", error: failure });
              } else {
                controller.enqueue({
                  type: "finish",
                  finishReason: result.finishReason,
                  usage: result.usage,
                  providerMetadata: result.providerMetadata,
                });
              }
              controller.close();
            },
          }),
        }),
    };
    const streamed = streamText({
      model: wrapEveModel(provider, scope, store),
      prompt: "mock",
      maxRetries: 0,
      abortSignal: abort.signal,
      onError: () => {},
    });
    const kinds: string[] = [];
    for await (const part of streamed.stream) {
      kinds.push(part.type);
      if (outcome === "abort" && part.type === "text-delta") {
        abort.abort(new Error("user cancelled"));
      }
    }
    expect(store.authorize).toHaveBeenCalledOnce();
    expect(store.begin).toHaveBeenCalledOnce();
    expect(kinds).toContain("text-delta");
    if (outcome === "finish") {
      expect(store.finish).toHaveBeenCalledOnce();
      expect(kinds).toContain("finish");
      expect(logError).not.toHaveBeenCalled();
    } else {
      expect(store.finish).not.toHaveBeenCalled();
      expect(kinds).toContain(outcome);
      await vi.waitFor(() => {
        expect(logError).toHaveBeenCalledWith(
          expect.objectContaining({ ...scope, stage: "missing-receipt" }),
          "Eve accounting requires review"
        );
      });
    }
  }
);

it("retains a received charge if the consumer cancels during settlement", async () => {
  const store = ledger();
  const write = Promise.withResolvers<boolean>();
  const started = Promise.withResolvers<boolean>();
  const cancel = vi.fn();
  const source = new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      controller.enqueue({
        type: "finish",
        finishReason: result.finishReason,
        usage: result.usage,
        providerMetadata: result.providerMetadata,
      });
    },
    cancel,
  });
  vi.mocked(store.finish).mockImplementation(async () => {
    started.resolve(true);
    await write.promise;
  });
  const provider: LanguageModelV4 = {
    ...model(),
    doStream: async () => await Promise.resolve({ stream: source }),
  };
  const stream = await wrapEveModel(provider, scope, store).doStream({
    prompt: [],
  });
  const reader = stream.stream.getReader();
  logError.mockClear();
  const pending = reader.read();
  await started.promise;
  await reader.cancel("left");
  write.resolve(true);
  const read = await pending;
  expect(read.done).toBe(true);
  expect(store.finish).toHaveBeenCalledOnce();
  expect(cancel).toHaveBeenCalledOnce();
  expect(source.locked).toBe(false);
  expect(logError).not.toHaveBeenCalled();
});
