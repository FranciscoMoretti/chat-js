import { rejects } from "node:assert/strict";
import { expect, test } from "bun:test";
import { requestBoardGeneration } from "./integrations/board/generation-client";

test("Board joins an unfinished claim once and never retries access failures", async () => {
  const responses = [202, 200, 202, 202, 403];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      const status = responses.shift();
      return status === 200
        ? Response.json(["Completed"])
        : new Response(null, { status });
    },
  });
  try {
    const endpoint = server.url.href;
    expect(await requestBoardGeneration(endpoint)).toEqual(["Completed"]);
    await rejects(requestBoardGeneration(endpoint), /unavailable/u);
    expect(responses).toEqual([403]);
    await rejects(requestBoardGeneration(endpoint), /unavailable/u);
    expect(responses).toHaveLength(0);
  } finally {
    await server.stop(true);
  }
});
