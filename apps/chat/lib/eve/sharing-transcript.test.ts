import { getPublicEveTranscript } from "@/chatjs/plugins/sharing/public-conversation";
import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  snapshot: vi.fn(),
  receipts: vi.fn().mockResolvedValue([]),
  project: vi.fn().mockReturnValue([]),
}));
vi.mock("@/integrations/chat/server", () => ({
  chat: { publicReadFilter: vi.fn() },
}));
vi.mock("@/lib/db/branch-visibility", () => ({
  getPublicBranch: mocks.lookup,
}));
vi.mock("@/lib/db/published-tool-files", () => ({
  publishedToolFiles: vi.fn().mockResolvedValue(vi.fn()),
}));
vi.mock("@/lib/db/message-display", () => ({
  getEveMessageDisplayReceipts: mocks.receipts,
}));
vi.mock("./conversation-snapshot", () => ({
  readConversationSnapshot: mocks.snapshot,
}));
vi.mock("@/lib/eve/shared-messages", () => ({
  sharedEveMessages: mocks.project,
}));
const row = {
  id: "conversation",
  ownerId: "owner",
  sessionId: "session",
  title: "Shared",
  firstMessage: "Hello",
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.lookup.mockReset();
  mocks.snapshot.mockResolvedValue({ events: [] });
});
test("revocation during snapshot retrieval prevents disclosure", async () => {
  mocks.lookup.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
  expect(await getPublicEveTranscript(row.id)).toBeNull();
  expect(mocks.snapshot).toHaveBeenCalledExactlyOnceWith({
    ownerId: row.ownerId,
    sessionId: row.sessionId,
    timeoutMs: 15_000,
  });
  expect(mocks.project).not.toHaveBeenCalled();
});
test("private or missing shares never open a runtime session", async () => {
  mocks.lookup.mockResolvedValue(null);
  expect(await getPublicEveTranscript(row.id)).toBeNull();
  expect(mocks.snapshot).not.toHaveBeenCalled();
});

test("a changed binding cannot expose the old snapshot through a new share", async () => {
  mocks.lookup
    .mockResolvedValueOnce(row)
    .mockResolvedValueOnce({ ...row, sessionId: "replacement" });
  expect(await getPublicEveTranscript(row.id)).toBeNull();
  expect(mocks.project).not.toHaveBeenCalled();
});
