import { getOwnedBranchSession } from "../db/owned-branches";
import { readConversationSnapshot } from "../eve/conversation-snapshot";

/** Pin the exact binding across worker I/O. A missing binding differs from a failed read. */
export const readOwnedSnapshot = async ({
  ownerId,
  branchId,
  sessionId: expectedSession,
  timeoutMs,
}: Readonly<{
  ownerId: string;
  branchId: string;
  sessionId?: string;
  timeoutMs: number;
}>) => {
  const sessionId = await getOwnedBranchSession(ownerId, branchId);
  if (
    sessionId === null ||
    sessionId === "" ||
    (expectedSession !== undefined && sessionId !== expectedSession)
  ) {
    return null;
  }
  const snapshot = await readConversationSnapshot({
    ownerId,
    sessionId,
    timeoutMs,
  });
  return (await getOwnedBranchSession(ownerId, branchId)) === sessionId
    ? { sessionId, events: snapshot.events }
    : null;
};
