import { and, eq } from "drizzle-orm";
import { boardFeedback } from "./database/tables";
import { getDb } from "@/lib/db/client";

export const threadVotes = async (
  userId: string,
  rootId: string,
  vote?: {
    readonly messageId: string;
    readonly revision: number;
    readonly type: "up" | "down";
  }
) => {
  if (vote) {
    const { messageId, revision, type } = vote;
    const value = { revision, isUpvoted: type === "up" };
    await getDb()
      .insert(boardFeedback)
      .values({ userId, rootId, messageId, ...value })
      .onConflictDoUpdate({
        target: [
          boardFeedback.userId,
          boardFeedback.rootId,
          boardFeedback.messageId,
        ],
        set: value,
      });
  }
  return await getDb()
    .select({
      messageId: boardFeedback.messageId,
      revision: boardFeedback.revision,
      isUpvoted: boardFeedback.isUpvoted,
    })
    .from(boardFeedback)
    .where(
      and(eq(boardFeedback.userId, userId), eq(boardFeedback.rootId, rootId))
    );
};
