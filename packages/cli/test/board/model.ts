import { z } from "zod";

export const denied = "Review this failing request";
export const providerError = "sensitive backend fixture";

export const answer = "Deterministic worker answer";

export const questions = [
  "What should I check?",
  "How can I test it?",
  "Who should review it?",
];
export const title = "Flower Review";
interface GatewayOptions {
  record?: (kind: "title" | "suggestions") => Promise<void>;
  intercept?: (body: string) => Promise<Response | null>;
  script?: (
    messages: string,
    tools: readonly { name: string; parameters?: unknown }[]
  ) => string | { name: string; input: object };
}

export const model = ({ record, intercept, script }: GatewayOptions = {}) =>
  Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 120,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/v1/models") {
        return Response.json({
          data: ["gpt-5-mini", "gpt-5-nano"].map((id) => ({
            id,
            object: "model",
            owned_by: "openai",
          })),
        });
      }
      if (pathname !== "/v1/chat/completions") {
        return new Response(null, { status: 404 });
      }
      const {
        stream,
        model: modelId,
        messages,
        tools,
      } = z
        .object({
          model: z.enum(["gpt-5-mini", "gpt-5-nano"]),
          messages: z.array(z.unknown()),
          tools: z
            .array(
              z.object({
                function: z.object({
                  name: z.string(),
                  parameters: z.unknown(),
                }),
              })
            )
            .optional(),
          stream: z.boolean().optional(),
        })
        .parse(await request.json());
      if (modelId === "gpt-5-mini") {
        const response = await intercept?.(JSON.stringify(messages));
        if (response) {
          return response;
        }
      }
      const completion = {
        model: modelId,
        id: `ch-${crypto.randomUUID()}`,
        created: Math.floor(Date.now() / 1000),
      };
      let content = answer;
      if (modelId === "gpt-5-nano") {
        if (
          JSON.stringify(messages).includes("What question should I ask next?")
        ) {
          await record?.("suggestions");
          // Keep the provider call in flight while a second browser request joins it.
          await Bun.sleep(350);
          content = JSON.stringify({ suggestions: questions });
        } else {
          await record?.("title");
          content = title;
        }
      }
      const result =
        modelId === "gpt-5-mini"
          ? script?.(
              JSON.stringify(messages),
              (tools ?? []).map((tool) => tool.function)
            )
          : undefined;
      const message =
        typeof result === "object"
          ? {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  index: 0,
                  id: `call_${crypto.randomUUID()}`,
                  type: "function",
                  function: {
                    name: result.name,
                    arguments: JSON.stringify(result.input),
                  },
                },
              ],
            }
          : { role: "assistant", content: result ?? content };
      const end = typeof result === "object" ? "tool_calls" : "stop";
      const usage = {
        prompt_tokens: 6,
        completion_tokens: 4,
        total_tokens: 10,
      };
      if (stream !== true) {
        return Response.json({
          ...completion,
          choices: [{ index: 0, message, finish_reason: end }],
          usage,
        });
      }
      const events = [
        { index: 0, delta: message, finish_reason: null },
        { index: 0, delta: {}, finish_reason: end },
      ].map(
        (choice) =>
          `data: ${JSON.stringify({ ...completion, object: "chat.completion.chunk", choices: [choice], usage })}\n\n`
      );
      return new Response(`${events.join("")}data: [DONE]\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
