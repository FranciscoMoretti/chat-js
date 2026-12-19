import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "@/app/api/mcp/oauth/callback/route";
import { MissingCredentialsError } from "@/chatjs/integrations/setup/required-credentials";

const HTTP_STATUS = {
  temporaryRedirect: 307,
};
const PUBLIC_ORIGIN = "https://chat.example.test";

const mocks = vi.hoisted(() => ({
  consume: vi.fn(),
  finishAuth: vi.fn(),
  getConnector: vi.fn(),
  getSession: vi.fn(),
  invalidate: vi.fn(),
  removeClient: vi.fn(),
  requireCredentials: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("@/chatjs/plugins/mcp/setup", () => ({
  requireMcpCredentials: mocks.requireCredentials,
}));
vi.mock("@/chatjs/plugins/mcp/oauth/mcp-client-manager", () => ({
  createMcpClientForCallback: () => ({ finishAuth: mocks.finishAuth }),
  removeMcpClient: mocks.removeClient,
}));
vi.mock("@/chatjs/plugins/mcp/oauth/cache", () => ({
  invalidateAllMcpCaches: mocks.invalidate,
}));
vi.mock("@/chatjs/plugins/mcp/db/mcp-queries", () => ({
  consumePendingOAuthSession: mocks.consume,
  getMcpConnectorById: mocks.getConnector,
}));
vi.mock("@/lib/logger", () => ({
  createModuleLogger: (): {
    error: (...arguments_: readonly unknown[]) => unknown;
    info: (...arguments_: readonly unknown[]) => unknown;
  } => ({ error: vi.fn(), info: vi.fn() }),
}));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: "owner" } });
});

it.each(["code=code", "error=access_denied"])(
  "requires an authenticated account before processing %s",
  async (result) => {
    mocks.getSession.mockResolvedValue(null);
    const response = await GET(
      new NextRequest(
        `${PUBLIC_ORIGIN}/api/mcp/oauth/callback?${result}&state=state`
      )
    );
    expect(response.headers.get("location")).toContain(
      "/settings/connectors?error="
    );
    expect(mocks.getSession).toHaveBeenCalledWith(
      expect.objectContaining({
        query: { disableCookieCache: true },
      })
    );
    expect(mocks.consume).not.toHaveBeenCalled();
    expect(mocks.finishAuth).not.toHaveBeenCalled();
    expect(mocks.removeClient).not.toHaveBeenCalled();
  }
);

it("returns a successful proxy-hosted callback to the browser's origin", async () => {
  mocks.consume.mockResolvedValue({
    mcpConnectorId: "connector",
    state: "private-key",
  });
  mocks.getConnector.mockResolvedValue({ id: "connector", userId: "owner" });

  const response = await GET(
    new NextRequest(
      "https://deploy.example.test/api/mcp/oauth/callback?code=code&state=state"
    )
  );

  expect(mocks.consume).toHaveBeenCalledWith({
    state: "state",
    userId: "owner",
    cancel: false,
  });
  expect(mocks.finishAuth).toHaveBeenCalledWith("code", "private-key");
  expect(response.status).toBe(HTTP_STATUS.temporaryRedirect);
  expect(response.headers.get("location")).toBe(
    "/settings/connectors/connector?connected=1"
  );
});

it("rejects an unknown OAuth state before connecting", async () => {
  const response = await GET(
    new NextRequest(
      `${PUBLIC_ORIGIN}/api/mcp/oauth/callback?code=code&state=state`
    )
  );
  const location = new URL(
    response.headers.get("location") ?? "",
    PUBLIC_ORIGIN
  );
  expect(location.searchParams.get("error")).toBe(
    "Invalid or expired session. Please try again."
  );
  expect(mocks.getConnector).not.toHaveBeenCalled();
  expect(mocks.finishAuth).not.toHaveBeenCalled();
});

it("redirects an OAuth callback with an explicit setup error before accessing connector secrets", async () => {
  mocks.requireCredentials.mockImplementation(() => {
    throw new MissingCredentialsError("mcp", [
      { options: [["MCP_ENCRYPTION_KEY"]] },
    ]);
  });
  const response = await GET(
    new NextRequest(
      "https://chat.example.test/api/mcp/oauth/callback?code=code&state=state"
    )
  );
  expect(response.status).toBe(HTTP_STATUS.temporaryRedirect);
  const location = new URL(
    response.headers.get("location") ?? "",
    PUBLIC_ORIGIN
  );
  expect(location.pathname).toBe("/settings/connectors");
  expect(location.searchParams.get("error")).toBe(
    "Missing credentials for mcp: MCP_ENCRYPTION_KEY"
  );
  expect(mocks.getSession).not.toHaveBeenCalled();
});

it("provider cancellation deletes only pending state and returns a safe connector-scoped message", async () => {
  mocks.consume.mockResolvedValue({
    mcpConnectorId: "connector",
    state: "state",
  });
  const response = await GET(
    new NextRequest(
      "https://chat.example.test/api/mcp/oauth/callback?error=access_denied&state=state&error_description=secret"
    )
  );
  const location = new URL(
    response.headers.get("location") ?? "",
    PUBLIC_ORIGIN
  );
  expect(location.pathname).toBe("/settings/connectors/connector");
  expect(location.searchParams.get("error")).toBe(
    "Authorization was not completed. Please try connecting again."
  );
  expect(location.toString()).not.toContain("secret");
  expect(mocks.consume).toHaveBeenCalledWith({
    state: "state",
    userId: "owner",
    cancel: true,
  });
  expect(mocks.removeClient).toHaveBeenCalledWith("connector", "state");
  expect(mocks.invalidate).toHaveBeenCalledWith("connector");
});

it("does not invalidate another account's client on rejected cancellation", async () => {
  mocks.consume.mockResolvedValue(null);
  const response = await GET(
    new NextRequest(
      `${PUBLIC_ORIGIN}/api/mcp/oauth/callback?error=access_denied&state=state`
    )
  );
  expect(response.headers.get("location")).toContain(
    "/settings/connectors?error="
  );
  expect(mocks.removeClient).not.toHaveBeenCalled();
  expect(mocks.invalidate).not.toHaveBeenCalled();
});

it.each([null, "other"])(
  "rechecks ownership before exchange for connector owner %s",
  async (userId) => {
    mocks.consume.mockResolvedValue({
      mcpConnectorId: "connector",
      state: "private-key",
    });
    mocks.getConnector.mockResolvedValue({ id: "connector", userId });
    await GET(
      new NextRequest(
        `${PUBLIC_ORIGIN}/api/mcp/oauth/callback?code=code&state=state`
      )
    );
    expect(mocks.finishAuth).not.toHaveBeenCalled();
  }
);
