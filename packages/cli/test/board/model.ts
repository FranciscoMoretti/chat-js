import { z } from "zod";

export const answer = "Deterministic worker answer";

export const model = (intercept?: (body: string) => Promise<Response | null>) =>
  Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 120,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/v1/models") {
        return Response.json({
          data: [{ id: "gpt-5-mini", object: "model", owned_by: "openai" }],
        });
      }
      if (pathname !== "/v1/chat/completions") {
        return new Response(null, { status: 404 });
      }
      const body: unknown = await request.json();
      const response = await intercept?.(JSON.stringify(body));
      if (response) {
        return response;
      }
      const { stream } = z
        .object({
          model: z.literal("gpt-5-mini"),
          stream: z.boolean().optional(),
        })
        .parse(body);
      const completion = {
        model: "gpt-5-mini",
        id: `ch-${crypto.randomUUID()}`,
        created: Math.floor(Date.now() / 1000),
      };
      const message = { role: "assistant", content: answer };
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
