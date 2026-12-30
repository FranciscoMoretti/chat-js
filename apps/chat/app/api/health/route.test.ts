import * as timers from "node:timers/promises";

import { afterEach, expect, test, vi } from "vitest";

import { GET } from "./route";

const HTTP_STATUS = {
  ok: 200,
  serviceUnavailable: 503,
};

const database = vi.hoisted(() => vi.fn<() => Promise<void>>());
const dependencies = vi.hoisted(() => ["database"]);
const backend = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("node:timers/promises", { spy: true });
vi.mock("@/app.config", () => ({
  application: { dependencies },
}));
vi.mock("@/lib/eve/worker-dependencies", () => ({
  workerDependencies: { database, board: backend },
}));
vi.mock("@/lib/eve/connection-env", () => ({
  getEveEnv: () => ({
    EVE_INTERNAL_ORIGIN: "http://localhost:3790",
    NODE_ENV: "production",
  }),
}));

afterEach(() => {
  dependencies.splice(0, dependencies.length, "database");
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

test("requires a genuine Eve health response, not a login page", async () => {
  database.mockResolvedValue();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response("<html>login</html>"))
  );
  const resolvedResult1 = await GET();
  expect(resolvedResult1.status).toBe(HTTP_STATUS.serviceUnavailable);
});

test("reports ready only with database and Eve available", async () => {
  const timeout = vi.mocked(timers.setTimeout);
  database.mockResolvedValue();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(() =>
        Response.json({ ok: true, status: "ready", workflowId: "test" })
      )
  );
  const resolvedResult2 = await GET();
  expect(resolvedResult2.status).toBe(HTTP_STATUS.ok);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    new URL("http://localhost:3790/eve/v1/health"),
    expect.objectContaining({ cache: "no-store", redirect: "error" })
  );
  expect(timeout.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
  database.mockRejectedValue(new Error("database disconnected"));
  const resolvedResult3 = await GET();
  expect(resolvedResult3.status).toBe(HTTP_STATUS.serviceUnavailable);
  expect(timeout.mock.calls[1]?.[2]?.signal?.aborted).toBe(true);
});

test("bounds a stalled database check", async () => {
  const deadline = Promise.withResolvers<null>();
  vi.mocked(timers.setTimeout).mockReturnValueOnce(deadline.promise);
  database.mockReturnValue(Promise.withResolvers<never>().promise);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(() =>
        Response.json({ ok: true, status: "ready", workflowId: "test" })
      )
  );
  const request = GET();
  const [timeout] = vi.mocked(timers.setTimeout).mock.calls;
  const readinessTimeoutMs = 4500;
  expect(timeout?.[0]).toBe(readinessTimeoutMs);
  expect(timeout?.[2]?.signal?.aborted).toBe(false);
  // Let the other dependencies settle before releasing the deadline.
  await expect(
    Promise.race([request, timers.setImmediate("pending")])
  ).resolves.toBe("pending");
  deadline.resolve(null);
  const response = await request;
  expect(response.status).toBe(HTTP_STATUS.serviceUnavailable);
  expect(timeout?.[2]?.signal?.aborted).toBe(true);
}, 10_000);

const unavailableStatus = 503;
test("a failed shared worker makes the production instance unavailable", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: { readonly pathname: string }) => {
      if (url.pathname === "/eve/v1/health") {
        throw new Error("shared process exited");
      }
      return Response.json({ ok: true, status: "ready", workflowId: "test" });
    })
  );
  const response = await GET();
  expect(response.status).toBe(unavailableStatus);
  expect(await response.json()).toEqual({ status: "unavailable" });
});

test("an unavailable backend takes a healthy worker out of readiness", async () => {
  database.mockResolvedValue();
  dependencies.push("board");
  backend.mockRejectedValue(new Error("private backend connection details"));
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ ok: true, status: "ready", workflowId: "factory" })
      )
  );
  const response = await GET();
  expect(response.status).toBe(HTTP_STATUS.serviceUnavailable);
  expect(await response.json()).toEqual({ status: "unavailable" });
});
