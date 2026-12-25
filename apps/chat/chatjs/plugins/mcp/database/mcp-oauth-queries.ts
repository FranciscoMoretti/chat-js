import type {
  OAuthClientInformation,
  OAuthClientMetadata,
  OAuthTokens,
} from "@ai-sdk/mcp";
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import type { McpOAuthSession } from "@/chatjs/plugins/mcp/database/tables";
import { getDb } from "@/lib/db/client";
import {
  mcpConnector,
  mcpOAuthSession,
} from "@/chatjs/plugins/mcp/database/tables";
import { createModuleLogger } from "@/lib/logger";

const AUTHENTICATED_SESSION_LIMIT = 1;
const EMPTY_UPDATE_COUNT = 0;
const FIRST_QUERY_ROW_INDEX = 0;
const OMITTED_COLUMN_UPDATE = undefined;

const log = createModuleLogger("mcp-queries");

// Full client information includes both metadata and registration response
type OAuthClientInformationFull = OAuthClientMetadata & OAuthClientInformation;
type ReadonlyMetadataValue<Value> = Value extends readonly unknown[]
  ? Readonly<Value>
  : Value;
type ReadonlyClientInformation = {
  readonly [
    Property in keyof Omit<OAuthClientInformationFull, "jwks">
  ]: ReadonlyMetadataValue<OAuthClientInformationFull[Property]>;
} & { readonly jwks?: unknown };

// MCP OAuth Session queries

const getAuthenticatedSession = async ({
  mcpConnectorId,
}: Readonly<{
  mcpConnectorId: string;
}>): Promise<McpOAuthSession | undefined> => {
  const [session] = await getDb()
    .select()
    .from(mcpOAuthSession)
    .where(
      and(
        eq(mcpOAuthSession.mcpConnectorId, mcpConnectorId),
        isNotNull(mcpOAuthSession.tokens)
      )
    )
    .orderBy(desc(mcpOAuthSession.updatedAt))
    .limit(AUTHENTICATED_SESSION_LIMIT);
  return session;
};
const getSessionByState = async ({
  state,
}: Readonly<{ state: string }>): Promise<McpOAuthSession | undefined> => {
  const rows =
    state === ""
      ? []
      : await getDb()
          .select()
          .from(mcpOAuthSession)
          .where(eq(mcpOAuthSession.state, state));
  return rows.at(FIRST_QUERY_ROW_INDEX);
};
const createOAuthSession = async ({
  mcpConnectorId,
  serverUrl,
  state,
  codeVerifier,
  clientInfo,
}: Readonly<{
  mcpConnectorId: string;
  serverUrl: string;
  state: string;
  codeVerifier?: string;
  clientInfo?: ReadonlyClientInformation;
}>): Promise<McpOAuthSession> => {
  // Preserve active authorization attempts while pruning abandoned expired attempts.
  try {
    await getDb()
      .delete(mcpOAuthSession)
      .where(
        and(
          eq(mcpOAuthSession.mcpConnectorId, mcpConnectorId),
          isNull(mcpOAuthSession.tokens),
          sql`${mcpOAuthSession.createdAt} < now() - interval '1 hour'`
        )
      );
  } catch (error) {
    log.warn(
      { err: error, mcpConnectorId },
      "Could not clean up expired OAuth sessions"
    );
  }
  const [session] = await getDb()
    .insert(mcpOAuthSession)
    .values({
      clientInfo,
      codeVerifier,
      mcpConnectorId,
      serverUrl,
      state,
    })
    .returning();
  return session;
};
const requireSessionByState = async (
  state: string
): Promise<McpOAuthSession> => {
  const rows = await getDb()
    .select()
    .from(mcpOAuthSession)
    .where(eq(mcpOAuthSession.state, state));
  const session = rows.at(FIRST_QUERY_ROW_INDEX);
  if (!session) {
    throw new Error("OAuth session not found");
  }
  return session;
};
const setOAuthCodeVerifierOnceByState = async ({
  state,
  codeVerifier,
}: Readonly<{
  state: string;
  codeVerifier: string;
}>): Promise<McpOAuthSession> => {
  const updatedRows = await getDb()
    .update(mcpOAuthSession)
    .set({ codeVerifier })
    .where(
      and(
        eq(mcpOAuthSession.state, state),
        isNull(mcpOAuthSession.codeVerifier)
      )
    )
    .returning();
  const updated = updatedRows.at(FIRST_QUERY_ROW_INDEX);

  if (updated) {
    return updated;
  }

  return await requireSessionByState(state);
};
const setOAuthClientInfoOnceByState = async ({
  state,
  clientInfo,
}: Readonly<{
  state: string;
  clientInfo: ReadonlyClientInformation;
}>): Promise<McpOAuthSession> => {
  const updatedRows = await getDb()
    .update(mcpOAuthSession)
    .set({ clientInfo })
    .where(
      and(eq(mcpOAuthSession.state, state), isNull(mcpOAuthSession.clientInfo))
    )
    .returning();
  const updated = updatedRows.at(FIRST_QUERY_ROW_INDEX);

  if (updated) {
    return updated;
  }

  return await requireSessionByState(state);
};
const updateSessionByState = async ({
  state,
  updates,
}: Readonly<{
  state: string;
  updates: Readonly<{
    tokens?: Readonly<OAuthTokens> | null;
    clientInfo?: ReadonlyClientInformation | null;
    codeVerifier?: string | null;
  }>;
}>): Promise<McpOAuthSession> => {
  // Filter out undefined values - only include explicit values (including null)
  const setValues = Object.fromEntries(
    Object.entries(updates).filter(
      ([, value]: readonly [unknown, unknown]): boolean =>
        value !== OMITTED_COLUMN_UPDATE
    )
  );

  if (Object.keys(setValues).length === EMPTY_UPDATE_COUNT) {
    return await requireSessionByState(state);
  }

  const sessionRows = await getDb()
    .update(mcpOAuthSession)
    .set(setValues)
    .where(eq(mcpOAuthSession.state, state))
    .returning();
  const session = sessionRows.at(FIRST_QUERY_ROW_INDEX);
  if (!session) {
    throw new Error("OAuth session not found");
  }
  return session;
};
const saveTokensAndCleanup = async ({
  state,
  mcpConnectorId,
  tokens,
}: Readonly<{
  state: string;
  mcpConnectorId: string;
  tokens: Readonly<OAuthTokens>;
}>): Promise<McpOAuthSession> => {
  const sessionRows = await getDb()
    .update(mcpOAuthSession)
    .set({ tokens })
    .where(eq(mcpOAuthSession.state, state))
    .returning();
  const session = sessionRows.at(FIRST_QUERY_ROW_INDEX);

  if (!session) {
    throw new Error("OAuth session not found");
  }

  try {
    await getDb()
      .delete(mcpOAuthSession)
      .where(
        and(
          eq(mcpOAuthSession.mcpConnectorId, mcpConnectorId),
          isNull(mcpOAuthSession.tokens),
          sql`${mcpOAuthSession.createdAt} < now() - interval '1 hour'`,
          ne(mcpOAuthSession.state, state)
        )
      );
  } catch (error) {
    log.warn(
      { err: error, mcpConnectorId },
      "Could not clean up expired OAuth sessions"
    );
  }

  return session;
};
// Claim or cancel in one statement. Rotate the public state before exchanging
// the code so concurrent callbacks cannot reuse it, even on another instance.
// The SDK uses the new private key to read the same verifier and store tokens.
const consumePendingOAuthSession = async ({
  state,
  userId,
  cancel,
}: {
  readonly state: string;
  readonly userId: string;
  readonly cancel: boolean;
}): Promise<{ mcpConnectorId: string; state: string | null } | null> => {
  const pending = and(
    eq(mcpOAuthSession.state, state),
    isNull(mcpOAuthSession.tokens),
    sql`${mcpOAuthSession.createdAt} > now() - interval '10 minutes'`,
    inArray(
      mcpOAuthSession.mcpConnectorId,
      getDb()
        .select({ id: mcpConnector.id })
        .from(mcpConnector)
        .where(eq(mcpConnector.userId, userId))
    )
  );
  const fields = {
    mcpConnectorId: mcpOAuthSession.mcpConnectorId,
    state: mcpOAuthSession.state,
  };
  const [session] = cancel
    ? await getDb().delete(mcpOAuthSession).where(pending).returning(fields)
    : await getDb()
        .update(mcpOAuthSession)
        .set({ state: crypto.randomUUID() })
        .where(and(pending, isNotNull(mcpOAuthSession.codeVerifier)))
        .returning(fields);
  return session ?? null;
};
const deleteSessionByState = async ({
  state,
}: Readonly<{
  state: string;
}>): Promise<void> => {
  await getDb().delete(mcpOAuthSession).where(eq(mcpOAuthSession.state, state));
};
const deleteSessionsByConnectorId = async ({
  mcpConnectorId,
}: Readonly<{
  mcpConnectorId: string;
}>): Promise<void> => {
  await getDb()
    .delete(mcpOAuthSession)
    .where(eq(mcpOAuthSession.mcpConnectorId, mcpConnectorId));
};
export {
  createOAuthSession,
  consumePendingOAuthSession,
  deleteSessionByState,
  deleteSessionsByConnectorId,
  getAuthenticatedSession,
  getSessionByState,
  saveTokensAndCleanup,
  setOAuthClientInfoOnceByState,
  setOAuthCodeVerifierOnceByState,
  updateSessionByState,
};
export type { OAuthClientInformationFull };
