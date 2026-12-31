import { chatBindings } from "./chat-ready";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "../../app/api/agent/chat/route";
import { callChatApp } from "./call-chat-app";
import { chatCallbackAuthorization } from "./chat-callback";
import { handleWorkerDeletion } from "./lifecycle/handle-deletion";
import { requireEveDeletionLifecycle } from "./deletion-lifecycle";

const state = vi.hoisted(() => ({
  connected: true,
  check: vi.fn(),
  deleting: vi.fn(),
  retire: vi.fn(),
  purge: vi.fn(),
  world: vi.fn(),
  gateway: "fixture-secret-only",
}));
vi.mock("./worker-host", () => ({
  get connectAgent() {
    return state.connected;
  },
}));
vi.mock("./connection-env", () => ({
  getEveEnv: () => ({ EVE_GATEWAY_SECRET: state.gateway }),
}));
vi.mock("../db/health", () => ({ checkDatabase: state.check }));
vi.mock("../db/client", () => ({ getDb: () => ({ $client: {} }) }));
vi.mock("../db/workflow-backend", () => ({
  ensureWorkflowBackend: state.world,
}));
vi.mock("../db/eve-session-binding", () => ({
  getDeletingEveConversationForSession: state.deleting,
}));
vi.mock("../db/eve-subagents", () => ({ getEveSubagent: vi.fn() }));
vi.mock("./retire-session", () => ({
  retireEveSessionForDeletion: state.retire,
}));
vi.mock("./lifecycle/worker", () => ({
  workerDeletionLifecycle: () => ({ purge: state.purge }),
}));
vi.mock("./server", () => ({
  eveRequest: async (owner: string, path: string, init: RequestInit) =>
    await handleWorkerDeletion(
      new Request(new URL(path, "https://worker.test"), {
        ...init,
        headers: {
          authorization: `Bearer ${state.gateway}`,
          "x-chatjs-owner": owner,
        },
      })
    ),
}));

const callback = "https://chat.test/api/agent/chat";
const route = vi.fn(
  async (url: URL, init: RequestInit) => await POST(new Request(url, init))
);
beforeEach(() => {
  vi.clearAllMocks();
  state.connected = true;
  vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.test");
  vi.stubGlobal("fetch", route);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const request = (authorization: string) =>
  new Request(callback, {
    method: "POST",
    headers: { authorization },
    body: "{}",
  });
it("limits callbacks to a connected web host and a distinct server credential", async () => {
  const gateway = await POST(request(`Bearer ${state.gateway}`));
  expect(gateway.status).toBe(401);
  const malformed = await POST(request(chatCallbackAuthorization()));
  expect(malformed.status).toBe(400);
  state.connected = false;
  const local = await POST(request(chatCallbackAuthorization()));
  expect(local.status).toBe(404);
  expect(state.check).not.toHaveBeenCalled();
});
it("pins the app origin, never follows redirects, and fails closed on unavailable operations", async () => {
  const ready = await chatBindings();
  expect(await callChatApp("ready", ready)).toBe(true);
  expect(route.mock.calls[0]?.[0].href).toBe(callback);
  expect(route.mock.calls[0]?.[1]).toMatchObject({
    redirect: "error",
    cache: "no-store",
  });
  state.check.mockRejectedValueOnce(new Error("private database error"));
  await expect(callChatApp("ready", ready)).rejects.toThrow(
    "Chat operation unavailable"
  );
  expect(state.check).toHaveBeenCalledTimes(2);
  await expect(
    callChatApp("ready", null, AbortSignal.abort())
  ).rejects.toThrow();
  for (const origin of [
    "",
    "http://chat.test",
    "https://chat.test/user",
    "https://user@chat.test",
  ]) {
    vi.stubEnv("CHAT_APP_ORIGIN", origin);
    // oxlint-disable-next-line eslint/no-await-in-loop -- Each attempt uses its own process environment.
    await expect(callChatApp("ready", null)).rejects.toThrow("CHAT_APP_ORIGIN");
  }
  expect(route).toHaveBeenCalledTimes(2);
});
it("settles only a deleting session under the worker lock and requires a confirmed purge", async () => {
  const lifecycle = requireEveDeletionLifecycle("owner");
  const local = vi.fn();
  const purge = async () => await lifecycle.purge("session", local);
  state.deleting.mockResolvedValueOnce(null);
  await expect(purge()).rejects.toThrow("incomplete");
  expect(state.purge).not.toHaveBeenCalled();
  state.deleting.mockResolvedValue({ id: "branch" });
  const resources = { runIds: ["session"], streamIds: ["messages"] };
  state.purge.mockImplementation(
    async (_id: string, settle: () => Promise<void>) => {
      await settle();
      return resources;
    }
  );
  state.retire.mockRejectedValueOnce(new Error("usage still pending"));
  await expect(purge()).rejects.toThrow("incomplete");
  expect(await purge()).toEqual(resources);
  expect(state.retire).toHaveBeenCalledWith("owner", "session");
  expect(local).not.toHaveBeenCalled();
  expect(state.deleting).toHaveBeenCalledTimes(3);
  state.purge.mockResolvedValueOnce({ runIds: ["other"], streamIds: [] });
  await expect(purge()).rejects.toThrow("resource inventory");
});

it("rejects incompatible worker bindings before reporting readiness", async () => {
  const ready = await chatBindings();
  expect(await callChatApp("ready", { ...ready, tools: ["unknown"] })).toBe(
    false
  );
  expect(await callChatApp("ready", { ...ready, gateway: "unknown" })).toBe(
    false
  );
  expect(state.check).not.toHaveBeenCalled();
});
