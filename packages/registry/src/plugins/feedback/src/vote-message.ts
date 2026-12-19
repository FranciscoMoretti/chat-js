import { conversationOf } from "eve/client";
import { readOwnedSnapshot } from "@/lib/conversations/owned-snapshot";
import { saveEveMessageVote } from "./feedback-queries";

const VOTE_SNAPSHOT_TIMEOUT_MS = 15_000;

export const voteEveMessage = async (
  ownerId: string,
  input: {
    readonly branchId: string;
    readonly messageId: string;
    readonly type: "up" | "down";
  }
): Promise<Awaited<ReturnType<typeof saveEveMessageVote>>> => {
  const snapshot = await readOwnedSnapshot({
    ownerId,
    branchId: input.branchId,
    timeoutMs: VOTE_SNAPSHOT_TIMEOUT_MS,
  });
  if (!snapshot) {
    return null;
  }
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
    input.type === "up",
    snapshot.sessionId
  );
};
