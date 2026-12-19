import type { HookContext } from "eve/hooks";
import { resolveEveConversationScope } from "./conversation-scope";
import { requireAccountSession } from "./session-identity";

/** Resolve a verified account hook's root. Children never claim inherited reservations. */
export const resolveAccountBranch = async (
  session: Readonly<Pick<HookContext["session"], "id" | "auth" | "parent">>,
  signal: AbortSignal
) => {
  requireAccountSession(session);
  const { initiator } = session.auth;
  return await resolveEveConversationScope(
    initiator?.principalId,
    session.parent?.rootSessionId ?? session.id,
    signal,
    session.parent ? undefined : initiator?.attributes.chatjsReservationId
  );
};
