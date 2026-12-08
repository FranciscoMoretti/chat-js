import { expect, test } from "vitest";
import { workerDispatch } from "./worker-dispatch";

test("worker rollover and readiness keep the delivery identity across session changes", async () => {
  const responses = [
    Response.json({ sessionId: "old" }),
    Response.json({ code: "session_not_active" }, { status: 409 }),
    Response.json({ sessionId: "new" }),
    Response.json({ code: "session_not_ready" }, { status: 409 }),
    Response.json({ ok: true }, { status: 202 }),
  ];
  const calls: { path: string; body: RequestInit["body"] }[] = [];
  const worker = workerDispatch("factory", async (path, { body }) => {
    calls.push({ path, body });
    const response = responses.shift();
    if (!response) {
      throw new Error("Unexpected request");
    }
    return await Promise.resolve(response);
  });
  const input = {
    message: "event",
    idempotencyKey: "cursor",
    clientContext: { board: { thread: "t" } },
  };
  await worker.deliver("thread-t", input, AbortSignal.timeout(5000), [0]);
  const path = "/eve/factory/v1/session";
  const open = { path, body: JSON.stringify({ operationId: "thread-t" }) };
  const body = JSON.stringify(input);
  expect(calls).toEqual([
    open,
    { path: `${path}/old`, body },
    open,
    { path: `${path}/new`, body },
    { path: `${path}/new`, body },
  ]);
});
