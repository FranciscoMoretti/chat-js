import { Client } from "eve/client";
import type { SessionSnapshot } from "eve/client";
import { getEveConnectionOptions } from "./connection-options";
import { assertAgentConfigured } from "./readiness";

/** Read an existing session using the owner and session ID from an authorized binding.
 * Callers decide access and how to project the events. An unavailable history must
 * reject so it cannot be mistaken for an empty conversation.
 */
export const readConversationSnapshot = async ({
  ownerId,
  sessionId,
  timeoutMs,
}: {
  readonly ownerId: string;
  readonly sessionId: string;
  readonly timeoutMs: number;
}): Promise<SessionSnapshot> => {
  assertAgentConfigured();
  const client = new Client(getEveConnectionOptions(ownerId));
  return await client.sessions
    .attach(sessionId)
    .snapshot({ signal: AbortSignal.timeout(timeoutMs) });
};
