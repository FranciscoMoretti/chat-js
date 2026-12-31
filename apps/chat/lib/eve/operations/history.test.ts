import { afterEach, expect, it, vi } from "vitest";
import { nativeBranchHistory } from "../../../agent/lib/chat/branch-history";
import { readAccountHistory } from "../gateway-auth";
import { chatHistory } from "./history";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("../../db/eve-branch-history", () => ({
  resolveEveBranchHistory: lookup,
}));
vi.mock("../connection-env", () => ({
  getEveEnv: () => ({ EVE_GATEWAY_SECRET: "test-only" }),
}));

const caller = {
  authenticator: "chatjs-gateway",
  principalType: "user",
  principalId: "owner",
};
const reservationId = "01912345-1234-7123-8123-123456789abc";
const identity = { ownerId: caller.principalId, reservationId };

afterEach(() => {
  lookup.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("rejects another channel or caller-supplied history before querying Chat", async () => {
  await expect(
    readAccountHistory({ ...caller, authenticator: "another" }, reservationId)
  ).rejects.toThrow("authenticated owner");
  await expect(chatHistory({ ...identity, messages: [] })).rejects.toThrow();
  expect(lookup).not.toHaveBeenCalled();
});

it("rechecks the reservation on replay and distinguishes a new chat from an empty branch", async () => {
  lookup
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ messages: [] })
    .mockRejectedValueOnce(new Error("Branch initialization is unavailable."));
  await expect(chatHistory(identity)).resolves.toEqual({
    ...identity,
    messages: null,
  });
  await expect(chatHistory(identity)).resolves.toEqual({
    ...identity,
    messages: [],
  });
  await expect(chatHistory(identity)).rejects.toThrow("unavailable");
  expect(lookup).toHaveBeenLastCalledWith(caller.principalId, reservationId);
});

it("relays only validated history, preserving tool results and original positions", async () => {
  const tool = {
    type: "tool",
    name: "readFile",
    input: { path: "note" },
    output: "original",
  };
  lookup.mockResolvedValueOnce({
    messages: [
      { role: "user", parts: [], metadata: { private: true } },
      { role: "assistant", parts: [tool], modelId: "private/model" },
    ],
  });
  const reply = await chatHistory(identity);
  expect(reply.messages).toEqual([
    { role: "user", parts: [] },
    { role: "assistant", parts: [tool] },
  ]);
  vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.example.test");
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json(reply));
  vi.stubGlobal("fetch", transport);
  const history = await readAccountHistory(caller, reservationId);
  expect(history && nativeBranchHistory(history)).toEqual([
    { id: "1", role: "assistant", parts: [tool] },
  ]);
  const [call] = transport.mock.calls;
  expect(await new Request(...call).json()).toEqual({
    operation: "history",
    input: identity,
  });
  expect(lookup).toHaveBeenCalledOnce();
});

it.each([
  { ...identity, ownerId: "foreign", messages: null },
  { ...identity, reservationId: crypto.randomUUID(), messages: [] },
  { ...identity, messages: [{ role: "system", parts: [] }] },
  {
    ...identity,
    messages: [
      {
        role: "assistant",
        parts: [{ type: "tool", name: "readFile", input: {} }],
      },
    ],
  },
])(
  "rejects mismatched or invalid history without a local fallback",
  async (reply) => {
    vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.example.test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(reply)));
    await expect(readAccountHistory(caller, reservationId)).rejects.toThrow();
    expect(lookup).not.toHaveBeenCalled();
  }
);
