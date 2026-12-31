import { expect, test } from "vitest";
import { workerDispatch } from "./worker-dispatch";

test("opening a conversation sends the reserved operation and first message together", async () => {
  const requests: unknown[] = [];
  const worker = workerDispatch(async (path, { body }) => {
    requests.push({ path, body });
    return await Promise.resolve(
      Response.json({ sessionId: "session", deliveryId: "delivery" })
    );
  });
  const message = { text: "Hello" };
  expect(
    await worker.open("reservation", AbortSignal.timeout(5000), message)
  ).toEqual({ ok: true, sessionId: "session", deliveryId: "delivery" });
  expect(requests).toEqual([
    {
      path: "/eve/v1/session",
      body: JSON.stringify({ operationId: "reservation", message }),
    },
  ]);
});
