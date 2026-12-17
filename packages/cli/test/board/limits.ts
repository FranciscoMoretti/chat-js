import { expect } from "playwright/test";
import type { APIRequestContext } from "playwright/test";
import type { Sql } from "postgres";

export const verifyBoardLimits = async (
  request: APIRequestContext,
  database: Sql,
  origin: string
) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["cache-control"]).toContain("no-store");
  expect(await health.json()).toEqual({ status: "ready" });
  const headers = { origin, "x-chatjs-board": "1" };
  const foreign = await request.get("/api/workspace/board/me", {
    headers: { ...headers, origin: "https://other.example.org" },
  });
  expect(foreign.status()).toBe(403);
  // This installation has no GitHub integration or configured Slack mirror.
  await Promise.all(
    ["github", "slack"].map(async (provider) => {
      const disabled = await request.post(`/api/board/webhooks/${provider}`, {
        data: {},
      });
      expect(disabled.status()).toBe(404);
    })
  );
  const invalid = await request.post("/api/workspace", {
    headers,
    data: { name: "A".repeat(4096) },
  });
  expect(invalid.status()).toBe(413);

  // Exercise exhaustion without pushing 120 changes through the worker.
  const rows = await database`
    UPDATE "BoardWriteWindow" SET minute=now() + interval '1 minute', used=120
    WHERE action='change' AND "userId"=(SELECT id FROM "user" WHERE email='dev@localhost')
    RETURNING "userId"
  `;
  expect(rows).toHaveLength(1);
  try {
    const blocked = await request.post("/api/workspace/board/messages", {
      headers,
      data: { channel: "workspace/docs", text: "Should be throttled" },
    });
    expect(blocked.status()).toBe(429);
    expect(blocked.headers()["retry-after"]).toBe("60");
    const me = await request.get("/api/workspace/board/me", { headers });
    expect(me.status()).toBe(200);
    const upload = await request.post("/api/workspace/board/attachments", {
      headers: {
        ...headers,
        "content-type": "text/plain",
        "x-board-filename": "ok.txt",
      },
      data: Buffer.from("hello"),
    });
    expect(upload.status()).toBe(201);
  } finally {
    await database`DELETE FROM "BoardWriteWindow" WHERE "userId"=(SELECT id FROM "user" WHERE email='dev@localhost') AND action='change'`;
  }
};
