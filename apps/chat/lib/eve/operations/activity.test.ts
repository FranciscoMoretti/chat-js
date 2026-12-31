import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testHookContext } from "../../../tests/helpers/eve-hook-context";
import activity from "../../../agent/hooks/activity";
import { sendAccountActivity } from "../activity";
import { chatActivity } from "./activity";

const mocks = vi.hoisted(() => ({
  binding: vi.fn(),
  bind: vi.fn(),
  record: vi.fn(),
  save: vi.fn(),
  other: vi.fn(),
}));
vi.mock("eve/hooks", () => ({
  defineHook: <Value>(value: Value): Value => value,
}));
vi.mock("../../db/eve-session-binding", () => ({
  readEveSessionMapping: mocks.binding,
  bindAcceptedEveCreation: mocks.bind,
}));
vi.mock("../../db/owned-chats", () => ({
  recordEveConversationActivity: mocks.record,
}));
vi.mock("../connection-env", () => ({
  getEveEnv: () => ({ EVE_GATEWAY_SECRET: "test-only" }),
}));
vi.mock("@/chatjs/plugins/image-gallery/queries", () => ({
  saveImages: mocks.save,
}));
vi.mock("@/chatjs/generated/installed-chat", async () => {
  const { default: handler0 } =
    await import("@/chatjs/plugins/image-gallery/conversation/lifecycle");
  return {
    installedChat: [
      {
        pluginId: "image-gallery",
        ...handler0,
      },
      { pluginId: "other", onAccountActivity: mocks.other },
      { pluginId: "duplicate", onAccountActivity: mocks.other },
      { pluginId: "duplicate", onAccountActivity: mocks.other },
    ],
  };
});

const owner = {
  principalId: "owner",
  principalType: "user",
  attributes: {},
  authenticator: "chatjs-gateway",
} as const;
const session = {
  id: "root",
  auth: { initiator: owner, current: null },
  parent: undefined,
};
const binding = {
  id: "branch",
  ownerId: "owner",
  sessionId: "root",
  state: "bound",
};
const payload = {
  callId: "call",
  images: [
    {
      id: "artifact",
      name: "A",
      source: { kind: "svg", markup: "<svg></svg>" },
    },
  ],
};
const request = {
  kind: "plugin",
  pluginId: "image-gallery",
  payload,
  ownerId: "owner",
  sessionId: "root",
  isChild: false,
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.binding.mockResolvedValue(binding);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("relays the commit timestamp without a message body and skips non-account activity", async () => {
  const context = testHookContext({
    session: { ...session, turn: { id: "turn", sequence: 1 } },
  });
  const event = {
    type: "delivery.consumed",
    data: {
      turnId: "turn",
      deliveryId: "delivery",
      parts: [{ kind: "text", text: "private" }],
    },
  } as const;
  await activity.events?.["delivery.consumed"]?.(event, context);
  await activity.events?.["delivery.consumed"]?.(event, testHookContext());
  expect(mocks.record).toHaveBeenCalledExactlyOnceWith(
    "owner",
    "root",
    context.now
  );
  expect(mocks.binding).not.toHaveBeenCalled();
});
it("resolves the branch in Chat, preserves the Gallery call ID, and invokes only its installed handler", async () => {
  await sendAccountActivity(session, "image-gallery", payload);
  expect(mocks.binding).toHaveBeenCalledExactlyOnceWith({ sessionId: "root" });
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      ownerId: "owner",
      branchId: "branch",
      sessionId: "root",
    }),
    "call",
    payload.images
  );
  expect(mocks.other).not.toHaveBeenCalled();
});
it("refuses guests, services and changed accounts before contacting Chat", async () => {
  await Promise.all(
    [
      {
        initiator: { ...owner, principalType: "service" as const },
        current: null,
      },
      { initiator: { ...owner, authenticator: "guest" }, current: null },
      { initiator: owner, current: { ...owner, principalId: "other" } },
    ].map(async (auth) => {
      await expect(
        sendAccountActivity({ ...session, auth }, "other", null)
      ).rejects.toThrow("verified user");
    })
  );
  expect(mocks.binding).not.toHaveBeenCalled();
});
it("denies forged, unbound, revoked or child Gallery events without claiming a reservation", async () => {
  mocks.binding
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...binding, state: "deleting" });
  const reservationId = "01912345-1234-7123-8123-123456789abc";
  await expect(chatActivity(request)).rejects.toThrow("identity_pending");
  await expect(chatActivity(request)).rejects.toThrow("identity_deleted");
  await expect(chatActivity({ ...request, ownerId: "other" })).rejects.toThrow(
    "owner_mismatch"
  );
  await expect(
    chatActivity({ ...request, sessionId: "other" })
  ).rejects.toThrow("binding_conflict");
  await expect(
    chatActivity({ ...request, isChild: true, reservationId })
  ).rejects.toThrow("binding_conflict");
  await expect(chatActivity({ ...request, isChild: true })).rejects.toThrow(
    "root session"
  );
  await expect(
    chatActivity({ ...request, payload: { ...payload, branchId: "other" } })
  ).rejects.toThrow();
  await expect(
    chatActivity({ ...request, reservationId, deliveryId: "fake" })
  ).rejects.toThrow();
  expect(mocks.bind).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});
it("rejects missing or ambiguous plugin registrations without broadcasting activity", async () => {
  await expect(
    chatActivity({ ...request, pluginId: "removed" })
  ).rejects.toThrow("unique");
  await expect(
    chatActivity({ ...request, pluginId: "duplicate" })
  ).rejects.toThrow("unique");
  expect(mocks.other).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});
it("uses the same payload for connected workers without sending session credentials", async () => {
  vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.example.test");
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json(null));
  vi.stubGlobal("fetch", transport);
  const initiator = { ...owner, attributes: { sensitive: "private" } };
  await sendAccountActivity(
    { ...session, auth: { initiator, current: null } },
    "image-gallery",
    payload
  );
  const body = transport.mock.calls[0]?.[1]?.body;
  expect(typeof body === "string" && JSON.parse(body)).toEqual({
    operation: "activity",
    input: request,
  });
  expect(mocks.binding).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});
