import { expect, test, vi } from "vitest";

vi.mock("@/chatjs/generated/installed", () => ({
  nativeToolControls: [],
  hasProjectSelection: false,
}));
const { createConversationInput } = await import("../conversations/contracts");
const { eveHistoryInput } = await import("../conversations/history-input");

test("project selection fails clearly without the plugin while ordinary requests work", () => {
  const request = { operationId: crypto.randomUUID(), message: "Hello" };
  const projectId = crypto.randomUUID();
  expect(createConversationInput.safeParse(request).success).toBe(true);
  expect(() =>
    createConversationInput.parse({ ...request, projectId })
  ).toThrow("Project selection is unavailable");
  expect(() => eveHistoryInput.parse({ projectId })).toThrow(
    "Project selection is unavailable"
  );
});
