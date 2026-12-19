import { beforeEach, expect, it, vi } from "vitest";

import aiTitles from "@/chatjs/plugins/ai-titles/conversation/lifecycle";
import { runChatAfterCreate } from "../conversations/creation-effects";
import {
  EVE_TITLE_MAX_LENGTH,
  eveConversationTitleFallback,
} from "./conversation-title";

const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  model: vi.fn(),
  pending: vi.fn(),
  replace: vi.fn(),
  settle: vi.fn(),
}));

vi.mock("@/chatjs/generated/installed-chat", () => ({
  installedChat: [aiTitles],
}));
vi.mock("ai", () => ({ generateText: mocks.generate }));
vi.mock("@/lib/eve/model-selection", () => ({
  resolveAuxiliaryModel: mocks.model,
}));
vi.mock("@/lib/agent-config", () => ({
  agentConfig: { workflows: { title: "openai/gpt-5-nano" } },
}));
vi.mock("@/lib/db/eve-title", () => ({
  isEveRootTitlePending: mocks.pending,
  replaceEveRootFallbackTitle: mocks.replace,
  settleEveRootFallbackTitle: mocks.settle,
}));
vi.mock("@/lib/logger", () => ({
  createModuleLogger: () => ({ warn: vi.fn() }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.model.mockResolvedValue("title-model");
  mocks.pending.mockResolvedValue(true);
});

const run = async (message = "Hello") => {
  await runChatAfterCreate({ ownerId: "owner", branchId: "branch", message });
};

it("uses the configured title model and suggests a compact title for this creation", async () => {
  mocks.generate.mockResolvedValue({
    text: '"A Very Long Generated Title That Cannot Fit In The Conversation List"',
  });
  await run();
  expect(mocks.model).toHaveBeenCalledWith("openai/gpt-5-nano");
  expect(mocks.generate).toHaveBeenCalledWith(
    expect.objectContaining({ maxRetries: 0, model: "title-model" })
  );
  expect(mocks.pending).toHaveBeenCalledWith("owner", "branch", "Hello");
  expect(mocks.replace).toHaveBeenCalledWith(
    "owner",
    "branch",
    "Hello",
    "A Very Long Generated Title That Cannot"
  );
});
it("skips generation when a title has settled", async () => {
  mocks.pending.mockResolvedValue(false);
  await run();
  expect(mocks.generate).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});
it("leaves an empty suggestion pending for fallback settlement", async () => {
  mocks.generate.mockResolvedValue({ text: '   "..." ' });
  await run();
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(mocks.settle).toHaveBeenCalledWith("owner", "branch", "Hello");
});
it.each(["pending", "provider", "write"])(
  "settles the original fallback after a %s failure",
  async (stage) => {
    const message =
      "Explain the practical differences between server actions and route handlers";
    const fallback = eveConversationTitleFallback(message);
    mocks.generate.mockResolvedValue({ text: "New title" });
    const failure = {
      pending: mocks.pending,
      provider: mocks.generate,
      write: mocks.replace,
    }[stage];
    failure?.mockRejectedValue(new Error("unavailable"));
    await run(message);
    expect(fallback.length).toBeLessThanOrEqual(EVE_TITLE_MAX_LENGTH);
    expect(mocks.settle).toHaveBeenCalledWith("owner", "branch", fallback);
    if (stage !== "write") {
      expect(mocks.replace).not.toHaveBeenCalled();
    }
  }
);
