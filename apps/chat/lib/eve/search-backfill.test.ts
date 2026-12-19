import { beforeEach, expect, it, vi } from "vitest";
import type { indexEveSearchText } from "@/chatjs/plugins/search/search-queries";

import { backfillEveSearchConversation } from "@/chatjs/plugins/search/search-backfill";

const mocks = vi.hoisted(() => ({
  index: vi.fn<typeof indexEveSearchText>(),
  snapshot: vi.fn(),
}));
vi.mock("@/chatjs/plugins/search/search-queries", () => ({
  indexEveSearchText: mocks.index,
}));
vi.mock("../conversations/owned-snapshot", () => ({
  readOwnedSnapshot: mocks.snapshot,
}));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.snapshot.mockResolvedValue({
    events: [
      {
        data: {
          deliveryId: "import",
          turnId: "import-turn",
          parts: [],
          history: Array.from({ length: 300 }, (_, index) => ({
            text: `Restored message ${index}`,
            role: "user",
          })),
        },
        type: "delivery.consumed",
      },
      {
        data: {
          parts: [{ kind: "text", text: "Newest message" }],
          deliveryId: "latest",
          turnId: "turn",
        },
        type: "delivery.consumed",
      },
    ],
  });
});

it("recovers every restored entry and the latest message, and can retry after a partial failure", async () => {
  mocks.index
    .mockResolvedValueOnce()
    .mockRejectedValueOnce(new Error("offline"));
  await expect(
    backfillEveSearchConversation("owner", "branch", "session")
  ).rejects.toThrow("offline");
  mocks.index.mockReset();
  await backfillEveSearchConversation("owner", "branch", "session");
  expect(mocks.index).toHaveBeenCalledTimes(4);
  expect(
    mocks.index.mock.calls
      .slice(0, 3)
      .map(
        (call: Readonly<(typeof mocks.index.mock.calls)[number]>) =>
          call[1].length
      )
  ).toEqual([100, 100, 100]);

  expect(
    mocks.index.mock.calls.flatMap(
      (call: Readonly<(typeof mocks.index.mock.calls)[number]>) => call[1]
    )
  ).toEqual([
    ...Array.from({ length: 300 }, (_, index) => ({
      key: `import:history:${index}`,
      text: `Restored message ${index}`,
    })),
    { key: "delivery:latest", text: "Newest message" },
  ]);
  expect(mocks.index).toHaveBeenLastCalledWith(
    { ownerId: "owner", branchId: "branch", sessionId: "session" },
    [{ key: "delivery:latest", text: "Newest message" }]
  );
});

it("keeps a failed history read retryable without indexing an empty result", async () => {
  const error = new Error("Worker unavailable");
  mocks.snapshot.mockRejectedValueOnce(error);
  await expect(
    backfillEveSearchConversation("owner", "branch", "session")
  ).rejects.toBe(error);
  expect(mocks.snapshot).toHaveBeenCalledExactlyOnceWith({
    ownerId: "owner",
    branchId: "branch",
    sessionId: "session",
    timeoutMs: 30_000,
  });
  expect(mocks.index).not.toHaveBeenCalled();
});

it("skips a stale branch binding before indexing", async () => {
  mocks.snapshot.mockResolvedValueOnce(null);
  await backfillEveSearchConversation("owner", "branch", "stale");
  expect(mocks.index).not.toHaveBeenCalled();
});
