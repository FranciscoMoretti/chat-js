import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { APICallError, wrapLanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { inspect } from "node:util";
import { expect, it, vi } from "vitest";
import { safeProviderErrors } from "./provider-errors";

// inspect includes stack paths, which can contain "private" on macOS.
const providerSecret = "q7n9x2k";
const failure = new APICallError({
  message: `${providerSecret} upstream message`,
  url: `https://provider.invalid/?key=${providerSecret}`,
  requestBodyValues: { prompt: `${providerSecret} question` },
  responseBody: `${providerSecret} response`,
  responseHeaders: { secret: `${providerSecret} token` },
  data: { details: `${providerSecret} data` },
  cause: new Error(`${providerSecret} cause`),
  statusCode: 429,
  isRetryable: true,
});
const expectFailure = async (operation: PromiseLike<unknown>) => {
  try {
    await operation;
  } catch (error) {
    checkFailure(error);
    return;
  }
  expect.fail("Expected the provider to reject");
};
const checkFailure = (error: unknown) => {
  expect(APICallError.isInstance(error)).toBe(true);
  expect(error).toMatchObject({
    message: "Model provider request failed",
    statusCode: 429,
    isRetryable: true,
    url: "",
    requestBodyValues: undefined,
    responseBody: undefined,
    responseHeaders: undefined,
    data: undefined,
    cause: undefined,
  });
  expect(inspect(error, { depth: null })).not.toContain(providerSecret);
};
it("keeps HTTP status and retryability without any raw provider error or nested cause", async () => {
  const model = wrapLanguageModel({
    middleware: safeProviderErrors,
    model: new MockLanguageModelV4({
      doGenerate: vi.fn().mockRejectedValue(failure),
      doStream: vi.fn().mockRejectedValue(failure),
    }),
  });
  await expectFailure(model.doGenerate({ prompt: [] }));
  await expectFailure(model.doStream({ prompt: [] }));
});
it("sanitizes error parts and stream rejections, without blocking earlier content", async () => {
  const stream = new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      controller.enqueue({ type: "text-start", id: "reply" });
      controller.enqueue({ type: "error", error: failure });
    },
    pull(controller) {
      controller.error(failure);
    },
  });
  const model = wrapLanguageModel({
    middleware: safeProviderErrors,
    model: new MockLanguageModelV4({
      doStream: vi.fn().mockResolvedValue({ stream }),
    }),
  });
  const result = await model.doStream({ prompt: [] });
  const reader = result.stream.getReader();
  expect(await reader.read()).toMatchObject({
    value: { type: "text-start", id: "reply" },
  });
  const part = await reader.read();
  if (part.value?.type !== "error") {
    throw new Error("Missing provider error");
  }
  checkFailure(part.value.error);
  await expectFailure(reader.read());
});
it("preserves cancellation without serializing the original reason", async () => {
  const cancel = vi.fn();
  const stream = new ReadableStream<LanguageModelV4StreamPart>({ cancel });
  const model = wrapLanguageModel({
    middleware: safeProviderErrors,
    model: new MockLanguageModelV4({
      doGenerate: vi
        .fn()
        .mockRejectedValue(new DOMException("private", "AbortError")),
      doStream: vi.fn().mockResolvedValue({ stream }),
    }),
  });
  await expect(model.doGenerate({ prompt: [] })).rejects.toMatchObject({
    name: "AbortError",
    message: "Model request aborted",
  });
  const result = await model.doStream({ prompt: [] });
  await result.stream.cancel("stop");
  expect(cancel).toHaveBeenCalledWith("stop");
});
