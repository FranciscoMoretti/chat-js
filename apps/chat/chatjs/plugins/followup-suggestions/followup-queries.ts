import { and, eq, exists } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { ownedBranches, withOwnedBranch } from "@/lib/db/owned-branches";
import { eveFollowup } from "./database/tables";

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
  const branches = ownedBranches(ownerId);
  await getDb()
    .update(eveFollowup)
    .set({ suggestions: [...suggestions] })
    .where(
      and(
        eq(eveFollowup.ownerId, ownerId),
        eq(eveFollowup.chatId, chatId),
        eq(eveFollowup.eventId, eventId),
        exists(
          getDb()
            .select({ id: branches.chatId })
            .from(branches)
            .where(
              and(
                eq(branches.chatId, eveFollowup.chatId),
                eq(branches.sessionId, eveFollowup.sessionId)
              )
            )
        )
      )
    );
};

export const getEveFollowup = async (
  ownerId: string,
  branchId: string,
  eventId: string
): Promise<readonly string[] | null> => {
  const branches = ownedBranches(ownerId);
  const [row] = await getDb()
    .select({ suggestions: eveFollowup.suggestions })
    .from(eveFollowup)
    .innerJoin(branches, eq(eveFollowup.chatId, branches.chatId))
    .where(
      and(
        eq(branches.branchId, branchId),
        eq(eveFollowup.ownerId, ownerId),
        eq(eveFollowup.eventId, eventId),
        exists(
          getDb()
            .select({ id: branches.chatId })
            .from(branches)
            .where(
              and(
                eq(branches.chatId, eveFollowup.chatId),
                eq(branches.sessionId, eveFollowup.sessionId)
              )
            )
        )
      )
    );
  return row?.suggestions ?? null;
};
