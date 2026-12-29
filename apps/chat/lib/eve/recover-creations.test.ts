import { beforeEach, expect, test, vi } from "vitest";
import { recoverEveCreations } from "./recover-creations";

const mocks = vi.hoisted(() => ({
  pending: vi.fn(),
  read: vi.fn(),
}));
vi.mock("../db/eve-creation", () => ({
  getEveCreation: mocks.read,
  listPendingEveCreations: mocks.pending,
}));
const operationId = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.pending.mockResolvedValue([{ state: "creating", operationId }]);
});
test("waits for a concurrent binding without dispatching the operation again", async () => {
  mocks.read.mockResolvedValue({ sessionId: "native-session", state: "bound" });
  await expect(recoverEveCreations("owner")).resolves.toBeUndefined();
  expect(mocks.read).toHaveBeenCalledWith("owner", operationId);
});
test("blocks on a lost dispatch receipt without replaying the command", async () => {
  mocks.pending.mockResolvedValue([{ state: "uncertain", operationId }]);
  await expect(recoverEveCreations("owner")).rejects.toThrow(
    "still being recovered"
  );
  expect(mocks.read).not.toHaveBeenCalled();
});
test("keeps admission closed when the bounded wait cannot prove a binding", async () => {
  mocks.read.mockResolvedValue({ sessionId: null, state: "uncertain" });
  await expect(recoverEveCreations("owner")).rejects.toThrow(
    "still being recovered"
  );
  expect(mocks.read).toHaveBeenCalledTimes(8);
});
