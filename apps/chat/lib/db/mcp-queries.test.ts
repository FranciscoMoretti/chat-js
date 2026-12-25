import { expect, it, vi } from "vitest";

import { createOAuthSession } from "../../chatjs/plugins/mcp/database/mcp-queries";

const mocks = vi.hoisted(() => ({
  prune: vi.fn(),
  returning: vi.fn(),
  warn: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/db/client", () => ({
  getDb: () => ({
    delete: (): { where: typeof mocks.prune } => ({ where: mocks.prune }),
    insert: (): { values: () => { returning: typeof mocks.returning } } => ({
      values: (): { returning: typeof mocks.returning } => ({
        returning: mocks.returning,
      }),
    }),
  }),
}));
vi.mock("@/lib/logger", () => ({
  createModuleLogger: (): { warn: typeof mocks.warn } => ({
    warn: mocks.warn,
  }),
}));

it("creates a new OAuth attempt even if expired-attempt cleanup fails", async () => {
  const error = new Error("cleanup failed");
  mocks.prune.mockRejectedValue(error);
  const session = { id: "new-session", state: "new-state" };
  mocks.returning.mockResolvedValue([session]);
  await expect(
    createOAuthSession({
      mcpConnectorId: "connector",
      serverUrl: "https://docs.example.test/mcp",
      state: "new-state",
    })
  ).resolves.toEqual(session);
  expect(mocks.warn).toHaveBeenCalledWith(
    { err: error, mcpConnectorId: "connector" },
    "Could not clean up expired OAuth sessions"
  );
});
