import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { testHookContext } from "../../tests/helpers/eve-hook-context";
import conversation from "../../agent/hooks/conversation";
import * as worker from "./call-chat-app";
import { confirmChatBinding } from "./operations/binding";
import { EveSessionMappingError } from "./session-mapping-error";
import { resolveEveConversationScope } from "./conversation-scope";

const mocks = vi.hoisted(() => ({
  bind: vi.fn(),
  read: vi.fn(),
}));
vi.mock("../db/eve-session-binding", () => ({
  bindAcceptedEveCreation: mocks.bind,
  readEveSessionMapping: mocks.read,
}));
const reservationId = "01912345-1234-7123-8123-123456789abc";
const resolve = async (id: unknown = reservationId, deliveryId = "delivery") =>
  await resolveEveConversationScope(
    "owner",
    "native",
    new AbortController().signal,
    id,
    deliveryId
  );
afterEach(() => {
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.read.mockResolvedValue({
    creationKind: "message",
    id: reservationId,
    ownerId: "owner",
    sessionId: null,
    state: "creating",
  });
});
it("binds the exact accepted session before the HTTP caller receives its reply", async () => {
  expect(await resolve()).toEqual({
    branchId: reservationId,
    ownerId: "owner",
  });
  expect(mocks.read).toHaveBeenCalledWith({ reservationId });
  expect(mocks.bind).toHaveBeenCalledWith(
    "owner",
    reservationId,
    "native",
    "delivery"
  );
});
it("waits for a trusted initial delivery when a reservation is still unbound", async () => {
  await expect(resolve(reservationId, "")).rejects.toMatchObject({
    code: "identity_pending",
  });
  expect(mocks.bind).not.toHaveBeenCalled();
});
it.each([
  [null, "identity_missing"],
  [{ ownerId: "foreign", state: "creating" }, "owner_mismatch"],
  [{ ownerId: "owner", state: "deleted" }, "identity_deleted"],
  [{ ownerId: "owner", state: "deleting" }, "identity_deleted"],
  [
    { ownerId: "owner", sessionId: "other", state: "bound" },
    "binding_conflict",
  ],
  [{ ownerId: "owner", sessionId: null, state: "bound" }, "binding_conflict"],
])(
  "rejects inconsistent or retired mapping %j",
  async (
    row: Readonly<
      | { ownerId: string; state: string }
      | { ownerId: string; sessionId: string; state: string }
      | { ownerId: string; sessionId: null; state: string }
      | null
    >,
    code
  ) => {
    mocks.read.mockResolvedValue(row);
    await expect(resolve()).rejects.toMatchObject({ code });
    expect(mocks.bind).not.toHaveBeenCalled();
  }
);
it("uses the existing reverse binding for sessions created before the attribute existed", async () => {
  mocks.read.mockResolvedValue({
    id: reservationId,
    ownerId: "owner",
    sessionId: "native",
    state: "bound",
  });
  expect(
    await resolveEveConversationScope(
      "owner",
      "native",
      new AbortController().signal
    )
  ).toEqual({ branchId: reservationId, ownerId: "owner" });
});
it("leaves pending copies to their resource journal", async () => {
  mocks.read.mockResolvedValue({
    creationKind: "copy",
    sessionId: null,
    id: reservationId,
    ownerId: "owner",
    state: "creating",
  });
  await expect(resolve()).rejects.toMatchObject({ code: "identity_pending" });
  expect(mocks.bind).not.toHaveBeenCalled();
});
it("does not call missing pre-attribute identity corruption", async () => {
  mocks.read.mockResolvedValue(null);
  await expect(
    resolveEveConversationScope("owner", "native", new AbortController().signal)
  ).rejects.toMatchObject({ code: "identity_pending" });
});

it("rejects malformed context and missing authentication before reading storage", async () => {
  await expect(resolve("not-a-reservation")).rejects.toMatchObject({
    code: "binding_conflict",
  });
  await expect(
    resolveEveConversationScope(
      undefined,
      "native",
      new AbortController().signal,
      reservationId
    )
  ).rejects.toMatchObject({ code: "unauthenticated" });
  expect(mocks.read).not.toHaveBeenCalled();
});

it("replays a lost confirmation without rebinding and checks deletion on every call", async () => {
  await resolve();
  const bound = {
    id: reservationId,
    ownerId: "owner",
    sessionId: "native",
    state: "bound",
  };
  mocks.read
    .mockResolvedValueOnce(bound)
    .mockResolvedValueOnce({ ...bound, state: "deleting" });
  expect(await resolve()).toEqual({
    branchId: reservationId,
    ownerId: "owner",
  });
  await expect(resolve()).rejects.toMatchObject({ code: "identity_deleted" });
  expect(mocks.bind).toHaveBeenCalledOnce();
});

it("preserves transaction conflicts without swallowing unexpected failures", async () => {
  mocks.bind.mockRejectedValueOnce(
    new EveSessionMappingError("binding_conflict")
  );
  await expect(resolve()).rejects.toMatchObject({ code: "binding_conflict" });
  mocks.bind.mockRejectedValueOnce(new Error("storage unavailable"));
  await expect(resolve()).rejects.toThrow("storage unavailable");
});

it("ignores inherited reservation and delivery evidence on a child turn", async () => {
  const context = testHookContext();
  await expect(
    conversation.events?.["turn.started"]?.(
      {
        type: "turn.started",
        data: {
          turnId: "turn_0",
          cause: { deliveryId: "delivery" },
          follows: null,
        },
      },
      {
        ...context,
        session: {
          ...context.session,
          id: "child",
          auth: {
            current: null,
            initiator: {
              attributes: { chatjsReservationId: reservationId },
              authenticator: "chatjs-gateway",
              principalId: "owner",
              principalType: "user",
            },
          },
          parent: {
            sessionId: "parent",
            rootSessionId: "root",
            callId: "call",
            turn: { id: "turn_0", sequence: 0 },
          },
        },
      }
    )
  ).rejects.toMatchObject({ code: "identity_pending" });
  expect(mocks.read).toHaveBeenCalledWith({ sessionId: "root" });
  expect(mocks.bind).not.toHaveBeenCalled();
});

it("requires a valid app request and checks cancellation before the write", async () => {
  const input = {
    ownerId: "owner",
    sessionId: "native",
    reservationId,
    deliveryId: "delivery",
  };
  await expect(
    confirmChatBinding({ ...input, reservationId: "invalid" })
  ).rejects.toThrow();
  await expect(
    confirmChatBinding({ ...input, sessionId: "" })
  ).rejects.toThrow();
  expect(mocks.read).not.toHaveBeenCalled();
  const controller = new AbortController();
  mocks.read.mockImplementationOnce(() => {
    controller.abort(new Error("cancelled"));
    return {
      id: reservationId,
      ownerId: "owner",
      sessionId: null,
      state: "uncertain",
      creationKind: "message",
    };
  });
  await expect(confirmChatBinding(input, controller.signal)).rejects.toThrow(
    "cancelled"
  );
  expect(mocks.bind).not.toHaveBeenCalled();
});

it.each([
  { ownerId: "other" },
  { sessionId: "other" },
  { branchId: "01912345-1234-7123-8123-123456789abd" },
])("rejects a mismatched Chat confirmation %j", async (change) => {
  vi.spyOn(worker, "callChatApp").mockResolvedValue({
    ownerId: "owner",
    sessionId: "native",
    branchId: reservationId,
    ...change,
  });
  await expect(resolve()).rejects.toMatchObject({ code: "binding_conflict" });
  expect(mocks.read).not.toHaveBeenCalled();
});
