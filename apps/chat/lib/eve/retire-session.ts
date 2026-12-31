import { reconcileEveWorkspaceTurn } from "./reconcile-workspace-turn";
import { isNonEmptyString } from "@/lib/is-non-empty-string";

import { Client } from "eve/client";
import type { SessionSnapshot } from "eve/client";

import { beginEveConversationDeletion } from "@/lib/db/eve-deletion";
import { getDeletingEveConversationForSession } from "@/lib/db/eve-session-binding";

import { assertAgentConfigured } from "./readiness";
import { getEveConnectionOptions } from "./connection-options";
import { ingestEveUsage } from "./usage";
import { reconcileEveSubagentUsage } from "./reconcile-subagent-usage";
import { requireEveDeletionLifecycle } from "./deletion-lifecycle";

const SESSION_RETIRE_TIMEOUT_MS = 30_000;
const RETIRED_SNAPSHOT_TIMEOUT_MS = 15_000;

const readRetiredSessionSnapshot = async (
  client: Readonly<Client>,
  sessionId: string
): Promise<SessionSnapshot> => {
  const session = client.sessions.attach(sessionId);
  const current = await session.snapshot({
    signal: AbortSignal.timeout(RETIRED_SNAPSHOT_TIMEOUT_MS),
  });
  if (current.events.some((event) => event.type === "session.ended")) {
    return current;
  }
  await session.end({
    reason: "Conversation deleted",
    signal: AbortSignal.timeout(SESSION_RETIRE_TIMEOUT_MS),
  });
  // End acknowledges submission before the terminal event is durable. Follow the
  // session from our snapshot; the pinned client's end-delivery reader does not follow.
  for await (const event of session.stream({
    follow: true,
    startIndex: current.session.streamIndex,
    signal: AbortSignal.timeout(SESSION_RETIRE_TIMEOUT_MS),
  })) {
    if (event.type === "session.ended") {
      break;
    }
  }
  const snapshot = await session.snapshot({
    signal: AbortSignal.timeout(RETIRED_SNAPSHOT_TIMEOUT_MS),
  });
  if (
    !snapshot.events.some(
      (event: { readonly type: string }) => event.type === "session.ended"
    )
  ) {
    throw new Error("Session retirement has not completed. Retry cleanup.");
  }
  return snapshot;
};

const reconcileRetiredSessionUsage = async (
  ownerId: string,
  sessionId: string,
  events: Readonly<SessionSnapshot["events"]>
): Promise<void> => {
  let unresolved = false;
  for (const event of events) {
    if (
      // oxlint-disable-next-line eslint/no-await-in-loop -- Preserve native event order before erasure.
      !(await ingestEveUsage(ownerId, sessionId, event))
    ) {
      unresolved = true;
    }
  }
  if (!(await reconcileEveSubagentUsage(ownerId, sessionId))) {
    unresolved = true;
  }
  if (unresolved) {
    throw new Error(
      "Usage must be reconciled before conversation data can be erased."
    );
  }
};

/**
 * Retires a deletion-pending session and settles its usage before erasure is allowed.
 * @param {string} ownerId - Owner authorized by the conversation's deletion state.
 * @param {string} sessionId - Bound native session to reset and inspect for terminal evidence.
 * @returns {Promise<SessionSnapshot>} The terminal snapshot after direct and subagent usage are reconciled; incomplete retirement throws.
 */
const retireEveSessionForDeletion = async (
  ownerId: string,
  sessionId: string
): Promise<SessionSnapshot> => {
  assertAgentConfigured();

  const conversation = await getDeletingEveConversationForSession(
    ownerId,
    sessionId
  );
  if (conversation === null) {
    throw new Error("Conversation is not pending deletion.");
  }
  const connection = getEveConnectionOptions(ownerId);
  const client = new Client({
    ...connection,
    headers: { ...connection.headers, "x-chatjs-deletion": "1" },
  });
  await reconcileEveWorkspaceTurn(ownerId, conversation.id);
  const snapshot = await readRetiredSessionSnapshot(client, sessionId);
  await reconcileRetiredSessionUsage(ownerId, sessionId, snapshot.events);
  await reconcileEveWorkspaceTurn(ownerId, conversation.id);
  return snapshot;
};

/**
 * Revokes family access and settles every bound session before resource erasure starts.
 * @param {string} ownerId - Owner whose conversation family is placed into deletion state.
 * @param {string} branchId - Conversation identifying the family whose bound sessions are retired.
 * @returns {Promise< | NonNullable<Awaited<ReturnType<typeof beginEveConversationDeletion>>> | undefined >} The deletion family after session retirement, or no result when no family is available.
 */
const retireEveFamilyForDeletion = async (
  ownerId: string,
  branchId: string
): Promise<
  | NonNullable<Awaited<ReturnType<typeof beginEveConversationDeletion>>>
  | undefined
> => {
  assertAgentConfigured();
  const lifecycle = requireEveDeletionLifecycle(ownerId);
  await lifecycle.check();
  const family = await beginEveConversationDeletion(ownerId, branchId);
  if (!family) {
    return undefined;
  }
  const sessionIds = family.conversations.map((conversation) => {
    if (!isNonEmptyString(conversation.sessionId)) {
      throw new Error("Resolve the missing session binding before cleanup.");
    }
    return conversation.sessionId;
  });
  await lifecycle.retire(sessionIds, async (sessionId) => {
    await retireEveSessionForDeletion(ownerId, sessionId);
  });
  return family;
};
export { retireEveFamilyForDeletion, retireEveSessionForDeletion };
