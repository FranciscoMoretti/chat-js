import { publishedToolFiles } from "@/lib/db/published-tool-files";
import { chat } from "@/integrations/chat/server";
import { getPublicBranch } from "../db/branch-visibility";
import { getEveMessageDisplayReceipts } from "../db/message-display";
import { readConversationSnapshot } from "../eve/conversation-snapshot";
import { sharedEveMessages } from "../eve/shared-messages";

export const readSharedTranscript = async (id: string, timeoutMs: number) => {
  const branch = await getPublicBranch(id, chat.publicReadFilter());
  if (!branch || branch.sessionId === null || branch.sessionId === "") {
    return null;
  }
  const { ownerId, sessionId } = branch;
  const snapshot = await readConversationSnapshot({
    ownerId,
    sessionId,
    timeoutMs,
  });
  const receipts = await getEveMessageDisplayReceipts(ownerId, sessionId);
  const resolveFile = await publishedToolFiles(ownerId, id, sessionId);
  const current = await getPublicBranch(id, chat.publicReadFilter());
  if (
    !current ||
    current.sessionId !== sessionId ||
    current.ownerId !== ownerId
  ) {
    return null;
  }
  return {
    id,
    ownerId,
    title: current.title,
    firstMessage: current.firstMessage,
    messages: sharedEveMessages(snapshot.events, receipts, resolveFile),
  };
};
