import { beforeEach, expect, test, vi } from "vitest";
import type { ChatRegistration } from "@/chatjs/core/chat/contracts";
import { chat } from "@/integrations/chat/server";
import { runChatAfterCreate } from "./creation-effects";

const mocks = vi.hoisted(() => {
  const plugins: ChatRegistration[] = [];
  return { plugins, warn: vi.fn(), settle: vi.fn() };
});
vi.mock("@/chatjs/generated/installed-chat", () => ({
  installedChat: mocks.plugins,
}));
vi.mock("../db/eve-title", () => ({
  settleEveRootFallbackTitle: mocks.settle,
}));
vi.mock("../logger", () => ({
  createModuleLogger: () => ({ warn: mocks.warn }),
}));
const context = {
  ownerId: "owner",
  branchId: "bound",
  message: "Private message",
};
beforeEach(() => {
  mocks.plugins.splice(0);
  mocks.warn.mockReset();
  mocks.settle.mockReset();
});

test("root creation enrichment is optional", async () => {
  await expect(runChatAfterCreate(context)).resolves.toBeUndefined();
  expect(mocks.warn).not.toHaveBeenCalled();
  expect(mocks.settle).toHaveBeenCalledWith(
    "owner",
    "bound",
    "Private message"
  );
});
test("one failed contribution does not prevent the remaining contributions or expose the message", async () => {
  const next = vi.fn<() => Promise<void>>().mockResolvedValue();
  mocks.plugins.push(
    {
      pluginId: "external",
      contribution: {
        afterCreate: vi
          .fn<() => Promise<void>>()
          .mockRejectedValue(new Error(context.message)),
      },
    },
    { afterCreate: next }
  );
  await expect(runChatAfterCreate(context)).resolves.toBeUndefined();
  expect(next).toHaveBeenCalledWith(expect.objectContaining(context));
  expect(mocks.settle).toHaveBeenCalledAfter(next);
  expect(mocks.warn).toHaveBeenCalledWith(
    { errorName: "Error", pluginId: "external" },
    "Chat afterCreate contribution failed"
  );
});

test("app-owned afterCreate failure still settles the fallback without exposing the message", async () => {
  const afterCreate = vi
    .spyOn(chat, "afterCreate")
    .mockRejectedValueOnce(new Error(context.message));
  try {
    await expect(runChatAfterCreate(context)).resolves.toBeUndefined();
    expect(mocks.settle).toHaveBeenCalledWith(
      "owner",
      "bound",
      "Private message"
    );
    expect(mocks.warn).toHaveBeenCalledWith(
      { errorName: "Error" },
      "Chat afterCreate failed"
    );
  } finally {
    afterCreate.mockRestore();
  }
});

test("branch failures identify the plugin without logging the event or stopping later work", async () => {
  const next = vi.fn<() => Promise<void>>().mockResolvedValue();
  mocks.plugins.push(
    {
      pluginId: "external",
      contribution: {
        afterBranch: vi
          .fn<() => Promise<void>>()
          .mockRejectedValue(new Error("secret")),
      },
    },
    { afterBranch: next }
  );
  const branch = { ownerId: "owner", branchId: "branch", sessionId: "secret" };
  await chat.afterBranch(branch);
  expect(next).toHaveBeenCalledWith(branch);
  expect(mocks.warn).toHaveBeenCalledWith(
    { pluginId: "external", errorName: "Error", branchId: "branch" },
    "Chat afterBranch contribution failed"
  );
});
