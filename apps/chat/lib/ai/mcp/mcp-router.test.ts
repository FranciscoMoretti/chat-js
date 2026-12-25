import { beforeEach, expect, it, vi } from "vitest";
import router from "@/chatjs/plugins/mcp/router";

const mocks = vi.hoisted(() => ({
  deleteSessions: vi.fn(),
  getConnector: vi.fn(),
  getSession: vi.fn(),
  invalidate: vi.fn(),
  removeClient: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: {} }));
vi.mock("@/chatjs/plugins/mcp/setup", () => ({
  requireMcpCredentials: vi.fn(),
}));
vi.mock("@/chatjs/plugins/mcp/database/mcp-queries", () => ({
  deleteSessionsByConnectorId: mocks.deleteSessions,
  getAuthenticatedSession: mocks.getSession,
  getMcpConnectorById: mocks.getConnector,
}));
vi.mock("@/chatjs/plugins/mcp/oauth/mcp-client-manager", () => ({
  removeMcpClient: mocks.removeClient,
}));
vi.mock("@/chatjs/plugins/mcp/oauth/cache", () => ({
  invalidateAllMcpCaches: mocks.invalidate,
}));

const input = { id: "00000000-0000-4000-8000-000000000001" };
const { mcp } = router.createCaller({
  user: {
    createdAt: new Date(),
    email: "owner@example.test",
    emailVerified: true,
    id: "owner",
    name: "Owner",
    updatedAt: new Date(),
  },
});

beforeEach(() => {
  vi.resetAllMocks();
});

it.each([null, "other-user"])(
  "rejects OAuth changes before touching sessions or clients for owner %s",
  async (userId) => {
    mocks.getConnector.mockResolvedValue({ ...input, userId });
    await expect(mcp.authorize(input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(mcp.disconnect(input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mocks.deleteSessions).not.toHaveBeenCalled();
    expect(mocks.removeClient).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  }
);

it("keeps shared connector status readable", async () => {
  mocks.getConnector.mockResolvedValue({ ...input, userId: null });
  mocks.getSession.mockResolvedValue({ tokens: { access_token: "fixture" } });
  await expect(mcp.checkAuth(input)).resolves.toEqual({
    hasSession: true,
    isAuthenticated: true,
  });
});

it("lets the owner disconnect their own connector", async () => {
  mocks.getConnector.mockResolvedValue({ ...input, userId: "owner" });
  await expect(mcp.disconnect(input)).resolves.toEqual({ success: true });
  expect(mocks.deleteSessions).toHaveBeenCalledExactlyOnceWith({
    mcpConnectorId: input.id,
  });
});
