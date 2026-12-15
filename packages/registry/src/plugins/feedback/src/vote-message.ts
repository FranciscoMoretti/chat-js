import { conversationOf } from "eve/client";
import { readConversationSnapshot } from "@/lib/eve/conversation-snapshot";
import {
  getFeedbackConversation,
  saveEveMessageVote,
} from "./feedback-queries";

const VOTE_SNAPSHOT_TIMEOUT_MS = 15_000;

export const voteEveMessage = async (
  ownerId: string,
  input: {
    readonly branchId: string;
    readonly messageId: string;
    readonly type: "up" | "down";
  }
): Promise<Awaited<ReturnType<typeof saveEveMessageVote>>> => {
  const conversation = await getFeedbackConversation(ownerId, input.branchId);

  if (
    !conversation ||
    typeof conversation.sessionId !== "string" ||
    conversation.sessionId === "" ||
    conversation.state !== "bound"
  ) {
    return null;
  }
  const snapshot = await readConversationSnapshot({
    ownerId,
    sessionId: conversation.sessionId,
    timeoutMs: VOTE_SNAPSHOT_TIMEOUT_MS,
  });
  const { messages } = conversationOf(snapshot.events);
  if (
    !messages.some(
      (message: { readonly id: string; readonly role: string }) =>
        message.id === input.messageId && message.role === "assistant"
    )
  ) {
    return null;
  }
  return await saveEveMessageVote(
    ownerId,
    input.branchId,
    input.messageId,
    input.type === "up"
  );
};
