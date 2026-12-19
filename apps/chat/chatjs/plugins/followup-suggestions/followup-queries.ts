import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { ownedBranches, withOwnedBranch } from "@/lib/db/owned-branches";
import { eveFollowup } from "./followup-schema";

/** Claim before any paid call. A crashed claim is deliberately never retried. */
export const claimEveFollowup = async (
  ownerId: string,
  sessionId: string,
  turnId: string,
  eventId: string
): Promise<string | null> =>
  await withOwnedBranch(
    { ownerId, sessionId, lock: "update" },
    async ({ tx, chatId }) => {
      const [claim] = await tx
        .insert(eveFollowup)
        .values({ chatId, ownerId, turnId, sessionId, eventId })
        .onConflictDoNothing()
        .returning({ chatId: eveFollowup.chatId });
      return claim?.chatId ?? null;
    }
  );

export const finishEveFollowup = async (
  ownerId: string,
  chatId: string,
  eventId: string,
  suggestions: readonly string[]
): Promise<void> => {
  await db
    .update(eveFollowup)
    .set({ suggestions: [...suggestions] })
    .where(
      and(
        eq(eveFollowup.ownerId, ownerId),
        eq(eveFollowup.chatId, chatId),
        eq(eveFollowup.eventId, eventId)
      )
    );
};

export const getEveFollowup = async (
  ownerId: string,
  branchId: string,
  eventId: string
): Promise<readonly string[] | null> => {
  const branches = ownedBranches(ownerId);
  const [row] = await db
    .select({ suggestions: eveFollowup.suggestions })
    .from(eveFollowup)
    .innerJoin(branches, eq(eveFollowup.chatId, branches.chatId))
    .where(
      and(
        eq(branches.branchId, branchId),
        eq(eveFollowup.ownerId, ownerId),
        eq(eveFollowup.eventId, eventId)
      )
    );
  return row?.suggestions ?? null;
};
