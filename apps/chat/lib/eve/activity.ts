import { callChatApp } from "./call-chat-app";
import { accountOwner } from "./session-identity";
import type { AccountSession } from "./session-identity";

/** Send only the plugin's data. Chat resolves ownership and the live branch. */
export const sendAccountActivity = async (
  session: AccountSession,
  pluginId: string,
  payload: unknown,
  signal?: AbortSignal
): Promise<unknown> => {
  const ownerId = accountOwner(session);
  if (ownerId === null) {
    throw new Error("Account activity requires a verified user.");
  }
  return await callChatApp(
    "activity",
    {
      kind: "plugin",
      pluginId,
      ownerId,
      sessionId: session.parent?.rootSessionId ?? session.id,
      isChild: Boolean(session.parent),
      reservationId: session.parent
        ? undefined
        : session.auth.initiator?.attributes.chatjsReservationId,
      payload,
    },
    signal
  );
};
