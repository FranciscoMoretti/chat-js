import type { LanguageModelV4CallOptions } from "@ai-sdk/provider";
import type { LanguageModelMiddleware } from "ai";
import { calls, deliveries, reply } from "eve/events";
import type { DynamicModelContext } from "eve";

type ThreadTools =
  | { settlement: (name: string) => boolean; publicTools?: never }
  | {
      publicTools: ReadonlySet<string>;
      verify: () => Promise<void>;
      settlement?: never;
    };

// Match EVE's model-facing result to a completed call on this turn. The
// persisted call output can contain private fields hidden by toModelOutput.
const publicResult = (
  prompt: LanguageModelV4CallOptions["prompt"],
  id: string,
  name: string
) => {
  for (const message of prompt) {
    if (message.role !== "tool") {
      continue;
    }
    for (const part of message.content) {
      if (
        part.type === "tool-result" &&
        part.toolCallId === id &&
        part.toolName === name
      ) {
        const { output } = part;
        if (output.type === "text" || output.type === "json") {
          return output.value;
        }
        if (output.type === "content") {
          return output.value
            .flatMap((item) => (item.type === "text" ? [item.text] : []))
            .join("\n");
        }
      }
    }
  }
  return null;
};

// The worker may also serve a personal account. Only consume text sent to
// this EVE session. Never forward the assembled worker prompt (memory,
// private instructions, provider references, tools, or files).
const threadPrompt = (
  { view, turn }: DynamicModelContext,
  instructions: string,
  policy: ThreadTools | undefined,
  prompt: LanguageModelV4CallOptions["prompt"]
) => {
  const { settlement, publicTools } = policy ?? {};
  if (!turn) {
    throw new Error("Board turn missing.");
  }
  const messages = deliveries(view);
  const text = (delivery: (typeof messages)[number]) =>
    delivery.parts
      ?.flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n") ?? "";
  const request = messages
    .filter((d) => d.turnId === turn.id)
    .map(text)
    .join("\n")
    .trim();
  if (!request) {
    throw new Error("Board text missing.");
  }
  const history = messages
    .filter((d) => d.turnId !== undefined && d.turnId !== turn.id)
    .slice(-5)
    .flatMap((d) => {
      if (d.turnId === undefined) {
        return [];
      }
      const answer = reply(view, d.turnId)
        .flatMap((part) =>
          part.kind === "text" &&
          part.phase === "reply" &&
          !part.interrupted &&
          typeof part.value === "string"
            ? [part.value]
            : []
        )
        .join("\n");
      return answer
        ? [{ request: text(d).slice(-1600), answer: answer.slice(0, 1600) }]
        : [];
    });
  const results = calls(view, { turnId: turn.id })
    .filter(
      (c) =>
        c.outcome !== undefined &&
        c.parentCallId === undefined &&
        (settlement?.(c.name) ?? publicTools?.has(c.name) ?? false)
    )
    .map(({ name, outcome, input, callId }) => ({
      name,
      outcome,
      ...(settlement
        ? { input }
        : outcome === "completed" && {
            output: publicResult(prompt, callId, name),
          }),
    }));
  return [
    { role: "system" as const, content: instructions },
    {
      role: "user" as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({ history, request, results }),
        },
      ],
    },
  ];
};

export const outputLimit = 1024;
const inputLimit = 64_000;

// Filtering the request is insufficient. A provider can still return a tool call.
export const threadPolicy = (
  context: DynamicModelContext,
  instructions: string,
  authorize: (inputBytes: number) => Promise<void>,
  policy?: ThreadTools
): LanguageModelMiddleware => {
  const { settlement, publicTools } = policy ?? {};
  const hasPublicTools = (publicTools?.size ?? 0) > 0;
  const allowed = (name: string) =>
    settlement?.(name) === true || publicTools?.has(name) === true;
  const available = (params: LanguageModelV4CallOptions, name: string) =>
    allowed(name) &&
    params.tools?.some((t) => t.type === "function" && t.name === name) ===
      true;
  return {
    specificationVersion: "v4",
    transformParams: async ({ params }) => {
      const prompt = threadPrompt(context, instructions, policy, params.prompt);
      const bytes = Buffer.byteLength(JSON.stringify(prompt));
      if (!settlement && bytes > inputLimit) {
        throw new Error("Board thread is too long.");
      }
      await authorize(bytes);
      const tools =
        settlement || hasPublicTools
          ? (params.tools?.filter(
              (tool) => tool.type === "function" && allowed(tool.name)
            ) ?? [])
          : [];
      return {
        ...params,
        prompt,
        tools,
        toolChoice: tools.length ? { type: "auto" } : { type: "none" },
        ...(!settlement && { maxOutputTokens: outputLimit }),
      };
    },
    wrapGenerate: async ({ doGenerate, params }) => {
      const result = await doGenerate();
      if (
        result.content.some(
          (part) =>
            part.type === "tool-call" && !available(params, part.toolName)
        )
      ) {
        throw new Error("Board tools unavailable.");
      }
      if (
        policy?.publicTools &&
        result.content.some((part) => part.type === "tool-call")
      ) {
        await policy.verify();
      }
      return result;
    },
    wrapStream: async ({ doStream, params }) => {
      const result = await doStream();
      return {
        ...result,
        stream: result.stream.pipeThrough(
          new TransformStream({
            async transform(part, controller) {
              if (
                ((part.type === "tool-call" ||
                  part.type === "tool-input-start") &&
                  !available(params, part.toolName)) ||
                (!settlement &&
                  !hasPublicTools &&
                  part.type.startsWith("tool-input-"))
              ) {
                throw new Error("Board tools unavailable.");
              }
              if (policy?.publicTools && part.type === "tool-call") {
                await policy.verify();
              }
              controller.enqueue(part);
            },
          })
        ),
      };
    },
  };
};
