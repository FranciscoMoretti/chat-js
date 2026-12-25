import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { ownedBranches, withOwnedBranch } from "@/lib/db/owned-branches";
import { eveVote } from "./database/tables";

export const getEveMessageVotes = (ownerId: string, branchId: string) => {
  const branches = ownedBranches(ownerId);
  return getDb()
    .select({ isUpvoted: eveVote.isUpvoted, messageId: eveVote.messageId })
    .from(eveVote)
    .innerJoin(branches, eq(branches.branchId, eveVote.branchId))
    .where(eq(branches.branchId, branchId));
};

/**
 * Saves a message vote after validating the message against the native Eve snapshot.
 * The owner and bound-conversation check runs under the conversation-family lock.
 * @param {string} ownerId - Owner submitting the vote.
 * @param {string} branchId - Bound conversation containing the message.
 * @param {string} messageId - Native message ID being rated.
 * @param {boolean} isUpvoted - Whether the message received a positive vote.
 * @param {string} expectedSessionId - Native session whose assistant message was checked.
 * @returns {Promise<{ isUpvoted: boolean; messageId: string } | null>} The saved vote, or null when the conversation is no longer bound to the owner.
 */
export const saveEveMessageVote = async (
  ownerId: string,
  branchId: string,
  messageId: string,
  isUpvoted: boolean,
  expectedSessionId: string
): Promise<Pick<
  typeof eveVote.$inferSelect,
  "isUpvoted" | "messageId"
> | null> =>
  await withOwnedBranch(
    { ownerId, branchId, lock: "family" },
    async ({ tx, sessionId }) => {
      if (sessionId !== expectedSessionId) {
        return null;
      }
      const [saved] = await tx
        .insert(eveVote)
        .values({ branchId, isUpvoted, messageId })
        .onConflictDoUpdate({
          set: { isUpvoted },
          target: [eveVote.branchId, eveVote.messageId],
        })
        .returning({
          isUpvoted: eveVote.isUpvoted,
          messageId: eveVote.messageId,
        });
      return saved;
    }
  );
