import assert from "node:assert/strict";
import { afterEach, expect, it, vi } from "vitest";

import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import { CreationRejectedError } from "./creation-contract";
import { requestConversation } from "./create-conversation";

const operation = {
  message: "yo",
  operationId: "00000000-0000-4000-8000-000000000001",
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("aborts a stalled creation without resending or changing its operation", async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(
    async (_url: string, init: ReadonlyNativeSurface<RequestInit>) => {
      const pending = Promise.withResolvers<Response>();
      init.signal?.addEventListener(
        "abort",
        () => {
          const reason: unknown = init.signal?.reason;
          assert.ok(reason instanceof DOMException);
          pending.reject(reason);
        },
        { once: true }
      );
      return await pending.promise;
    }
  );
  vi.stubGlobal("fetch", fetchMock);
  const result = expect(requestConversation(operation)).rejects.toThrow(
    "timed out"
  );
  await vi.advanceTimersByTimeAsync(30_000);
  await result;
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0]?.[1].body).toBe(JSON.stringify(operation));
});

it("returns the existing binding on retry and clears its deadline", async () => {
  vi.useFakeTimers();
  const binding = { id: operation.operationId, sessionId: "session-test" };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(binding)));
  await expect(requestConversation(operation)).resolves.toEqual(binding);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([400, 404])(
  "distinguishes definitive rejection (%i) from uncertain creation",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { creationRejected: true, error: "Unavailable" },
            { status }
          )
        )
    );
    await expect(requestConversation(operation)).rejects.toBeInstanceOf(
      CreationRejectedError
    );
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ error: "Unresolved" }, { status: 409 })
        )
    );
    await expect(requestConversation(operation)).rejects.not.toBeInstanceOf(
      CreationRejectedError
    );
  }
);

it("identifies a missing project only on a definitive rejection", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json(
        {
          code: "project_not_found",
          creationRejected: true,
          error: "Project not found",
        },
        { status: 404 }
      )
    )
  );
  await expect(requestConversation(operation)).rejects.toMatchObject({
    code: "project_not_found",
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { creationRejected: true, error: "Invalid model" },
          { status: 400 }
        )
      )
  );
  await expect(requestConversation(operation)).rejects.toMatchObject({
    code: undefined,
  });
});
it("automatically retries busy creation with the same operation identity", async () => {
  vi.useFakeTimers();
  const fetchMock = vi
    .fn<(_url: string, init: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(
      Response.json(
        { code: "usage_reconciliation_busy", error: "Busy" },
        { status: 503 }
      )
    )
    .mockResolvedValueOnce(
      Response.json({ id: operation.operationId, sessionId: "session" })
    );
  vi.stubGlobal("fetch", fetchMock);
  const result = requestConversation(operation);
  await vi.advanceTimersByTimeAsync(2000);
  await expect(result).resolves.toMatchObject({ sessionId: "session" });
  expect(fetchMock).toHaveBeenCalledTimes(2);

  expect(
    fetchMock.mock.calls.map(
      ([, init]: Readonly<(typeof fetchMock.mock.calls)[number]>) => init.body
    )
  ).toEqual([JSON.stringify(operation), JSON.stringify(operation)]);
});

it("retries a failed spending check only once with the same message", async () => {
  vi.useFakeTimers();
  const unavailable = Response.json(
    { code: "spending_check_unavailable", error: "Unavailable" },
    { status: 503 }
  );
  const fetchMock = vi
    .fn<(_url: string, init: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(unavailable.clone())
    .mockResolvedValueOnce(unavailable);
  vi.stubGlobal("fetch", fetchMock);
  const result = expect(requestConversation(operation)).rejects.toThrow(
    "We couldn’t check your credits. Try again in a moment."
  );
  await vi.advanceTimersByTimeAsync(30_000);
  await result;
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1]?.[1].body).toBe(JSON.stringify(operation));
});

it("shows a sign-in notice for the route's empty unauthorized response", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 401 }))
  );
  await expect(requestConversation(operation)).rejects.toThrow(
    "Sign in again to send your message."
  );
});

it("keeps the credit notice when the first check consumed half the deadline", async () => {
  vi.useFakeTimers();
  const delayed = Promise.withResolvers<Response>();
  const fetchMock = vi.fn().mockReturnValue(delayed.promise);
  vi.stubGlobal("fetch", fetchMock);
  const result = expect(requestConversation(operation)).rejects.toThrow(
    "We couldn’t check your credits."
  );
  await vi.advanceTimersByTimeAsync(16_000);
  delayed.resolve(
    Response.json(
      { code: "spending_check_unavailable", error: "Unavailable" },
      { status: 503 }
    )
  );
  await vi.advanceTimersByTimeAsync(14_000);
  await result;
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
