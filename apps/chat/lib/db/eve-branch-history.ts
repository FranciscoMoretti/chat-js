import { and, eq } from "drizzle-orm";
import { parseEveCopySeed } from "@/lib/eve/copy-seed";
import { getDb } from "./client";
import { eveConversation } from "./schema";

/** Only accepted server reservations can supply trusted branch history. */
export const resolveEveBranchHistory = async (
  ownerId: string,
  reservationId: string
) => {
  const [row] = await getDb()
    .select({
      state: eveConversation.state,
      parentBranchId: eveConversation.parentBranchId,
      initialSeed: eveConversation.initialSeed,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.id, reservationId),
        eq(eveConversation.ownerId, ownerId)
      )
    );
  if (row === undefined || !["creating", "uncertain"].includes(row.state)) {
    throw new Error("Branch initialization is unavailable.");
  }
  if (row.parentBranchId === null) {
    return null;
  }
  if (row.initialSeed === null) {
    throw new Error("Branch history was not captured.");
  }
  return parseEveCopySeed(row.initialSeed);
};
