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

// Pause an authenticated upload after the write budget proves that the server
// accepted the session. A revoked member must not finish the delayed write.
export const verifyRevokedUpload = async (
  request: APIRequestContext,
  db: Sql,
  origin: string
) => {
  const { cookies } = await request.storageState();
  const cookie = cookies
    .map(({ name, value }) => `${name}=${value}`)
    .join("; ");
  await db`DELETE FROM "BoardWriteWindow" WHERE action='upload' AND "userId"=(SELECT id FROM "user" WHERE email='member@example.com')`;
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const upload = writable.getWriter();
  const result = fetch(new URL("/api/workspace/board/attachments", origin), {
    method: "POST",
    headers: {
      cookie,
      origin,
      "x-chatjs-board": "1",
      "content-type": "text/plain",
      "x-board-filename": "delayed.txt",
    },
    body: readable,
    signal: AbortSignal.timeout(30_000),
  });
  try {
    await upload.write(Buffer.from("a"));
    await expect
      .poll(
        async () => {
          const rows =
            await db`SELECT 1 FROM "BoardWriteWindow" WHERE action='upload' AND "userId"=(SELECT id FROM "user" WHERE email='member@example.com')`;
          return rows.length;
        },
        { timeout: 15_000 }
      )
      .toBe(1);
    await db`UPDATE "user" SET email_verified=false WHERE email='member@example.com'`;
    await upload.close();
    const response = await result;
    expect(response.status).toBe(403);
  } finally {
    await upload.abort();
    await db`UPDATE "user" SET email_verified=true WHERE email='member@example.com'`;
  }
};
