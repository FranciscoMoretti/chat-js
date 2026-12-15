import { auth } from "@/lib/auth";
import { MissingCredentialsError } from "@/chatjs/plugins/mcp/required-credentials";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import { requireMcpCredentials } from "@/chatjs/plugins/mcp/setup";
import {
  createMcpClientForCallback,
  removeMcpClient,
} from "@/chatjs/plugins/mcp/oauth/mcp-client-manager";
import {
  consumePendingOAuthSession,
  getMcpConnectorById,
} from "@/chatjs/plugins/mcp/db/mcp-queries";
import { createModuleLogger } from "@/lib/logger";
import { invalidateAllMcpCaches } from "@/chatjs/plugins/mcp/oauth/cache";
import { loadMcpOAuthCallbackSearchParams } from "@/chatjs/plugins/mcp/search/mcp-search-params.server";

const hasNonEmptyValue = (value: string | null | undefined): value is string =>
  typeof value === "string" && value !== "";

const log = createModuleLogger("mcp-oauth-callback");
const TEMPORARY_REDIRECT = 307;

const redirectToConnector = ({
  connectorId,
  connected,
  errorMessage,
}: {
  readonly connectorId?: string;
  readonly connected?: boolean;
  readonly errorMessage?: string;
}): NextResponse => {
  const path = hasNonEmptyValue(connectorId)
    ? `/settings/connectors/${connectorId}`
    : "/settings/connectors";
  const searchParams = new URLSearchParams();
  if (connected === true) {
    searchParams.set("connected", "1");
  }
  if (hasNonEmptyValue(errorMessage)) {
    searchParams.set("error", errorMessage);
  }
  // Keep the browser on the callback origin when a proxy supplies a different host to Next.
  return new NextResponse(null, {
    headers: { Location: `${path}?${searchParams}` },
    status: TEMPORARY_REDIRECT,
  });
};

const oauthFailureResponse = (
  connector: Readonly<
    Pick<NonNullable<Awaited<ReturnType<typeof getMcpConnectorById>>>, "id">
  >,
  oauthError: unknown
): NextResponse => {
  log.error(
    {
      connectorId: connector.id,
      errorType: oauthError instanceof Error ? oauthError.name : "unknown",
    },
    "OAuth token exchange failed"
  );

  return redirectToConnector({
    connectorId: connector.id,
    errorMessage:
      "Could not complete connector authorization. Please try again.",
  });
};

export const GET = async (
  request: ReadonlyNativeSurface<NextRequest>
): Promise<NextResponse> => {
  const { code, state, error } = loadMcpOAuthCallbackSearchParams(request);

  try {
    requireMcpCredentials();
  } catch (setupError) {
    if (setupError instanceof MissingCredentialsError) {
      return redirectToConnector({ errorMessage: setupError.message });
    }
    throw setupError;
  }

  const cancel = hasNonEmptyValue(error);
  if (!hasNonEmptyValue(state) || !(cancel || hasNonEmptyValue(code))) {
    return redirectToConnector({
      errorMessage: "Missing authorization code or state parameter",
    });
  }

  // Desktop opens the system browser. Both sessions must authenticate as
  // the same connector owner, even when they have different cookie jars.
  const login = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  const userId = login?.user.id;
  if (!hasNonEmptyValue(userId)) {
    return redirectToConnector({
      errorMessage:
        "Sign in to the account that started this connection and try again.",
    });
  }
  const session = await consumePendingOAuthSession({
    state,
    userId,
    cancel,
  });
  if (!session || !hasNonEmptyValue(session.state)) {
    return redirectToConnector({
      errorMessage: "Invalid or expired session. Please try again.",
    });
  }

  if (cancel || !hasNonEmptyValue(code)) {
    await removeMcpClient(session.mcpConnectorId, state);
    invalidateAllMcpCaches(session.mcpConnectorId);
    return redirectToConnector({
      connectorId: session.mcpConnectorId,
      errorMessage:
        "Authorization was not completed. Please try connecting again.",
    });
  }

  const connector = await getMcpConnectorById({ id: session.mcpConnectorId });
  if (connector?.userId !== userId) {
    log.error({ connectorId: session.mcpConnectorId }, "Connector not found");
    return redirectToConnector({
      errorMessage: "MCP connector not found",
    });
  }

  try {
    // Create a fresh MCP client for callback handling
    // Don't use cached client - it might have stale/different state
    const mcpClient = createMcpClientForCallback({
      id: connector.id,
      name: connector.name,
      oauthClientId: connector.oauthClientId,
      oauthClientSecret: connector.oauthClientSecret,
      type: connector.type,
      url: connector.url,
    });

    // Complete the OAuth flow (don't connect first - just exchange the code)
    await mcpClient.finishAuth(code, session.state);
    invalidateAllMcpCaches(connector.id);

    log.info(
      { connectorId: connector.id },
      "OAuth flow completed successfully"
    );

    // Important: clear any cached MCP client that might be stuck in `authorizing`
    // from a pre-auth discovery attempt. Tokens are saved by finishAuth, but
    // cached clients may still keep an authorization URL in memory.
    await removeMcpClient(connector.id);

    return redirectToConnector({
      connected: true,
      connectorId: connector.id,
    });
  } catch (oauthError) {
    return oauthFailureResponse(connector, oauthError);
  }
};
