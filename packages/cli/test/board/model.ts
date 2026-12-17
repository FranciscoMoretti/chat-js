import { z } from "zod";

export const answer = "Deterministic worker answer";

export const questions = [
  "What should I check?",
  "How can I test it?",
  "Who should review it?",
];
export const title = "Flower Review";
export const model = (
  record?: (kind: "title" | "suggestions") => void,
  intercept?: (body: string) => Promise<Response | null>
) =>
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
      } = z
        .object({
          model: z.enum(["gpt-5-mini", "gpt-5-nano"]),
          messages: z.array(z.unknown()),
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
          record?.("suggestions");
          content = JSON.stringify({ suggestions: questions });
        } else {
          record?.("title");
          content = title;
        }
      }
      const message = { role: "assistant", content };
      const usage = {
        prompt_tokens: 6,
        completion_tokens: 4,
        total_tokens: 10,
      };
      if (stream !== true) {
        return Response.json({
          ...completion,
          choices: [{ index: 0, message, finish_reason: "stop" }],
          usage,
        });
      }
      const events = [
        { index: 0, delta: message, finish_reason: null },
        { index: 0, delta: {}, finish_reason: "stop" },
      ].map(
        (choice) =>
          `data: ${JSON.stringify({ ...completion, object: "chat.completion.chunk", choices: [choice], usage })}\n\n`
      );
      return new Response(`${events.join("")}data: [DONE]\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
