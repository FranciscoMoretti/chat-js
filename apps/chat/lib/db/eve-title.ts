import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "./client";
import { ownedBranches } from "./owned-branches";
import { eveChat } from "./schema";

// Recheck the same predicate on write. A manual rename wins even if its
// text happens to match the fallback observed before generation.
const pendingTitle = (
  ownerId: string,
  branchId: string,
  fallbackTitle: string
) => {
  const branches = ownedBranches(ownerId);
  return and(
    eq(eveChat.ownerId, ownerId),
    inArray(
      eveChat.id,
      getDb()
        .select({ chatId: branches.chatId })
        .from(branches)
        .where(eq(branches.branchId, branchId))
    ),
    eq(eveChat.title, fallbackTitle),
    eq(eveChat.titleStatus, "pending")
  );
};

export const isEveRootTitlePending = async (
  ownerId: string,
  branchId: string,
  fallbackTitle: string
): Promise<boolean> => {
  const [row] = await getDb()
    .select({ id: eveChat.id })
    .from(eveChat)
    .where(pendingTitle(ownerId, branchId, fallbackTitle));
  return Boolean(row);
};

export const replaceEveRootFallbackTitle = async (
  ownerId: string,
  branchId: string,
  fallbackTitle: string,
  generatedTitle: string
): Promise<boolean> => {
  const [row] = await getDb()
    .update(eveChat)
    .set({ title: generatedTitle, titleStatus: "generated" })
    .where(pendingTitle(ownerId, branchId, fallbackTitle))
    .returning({ id: eveChat.id });
  return Boolean(row);
};

export const settleEveRootFallbackTitle = async (
  ownerId: string,
  branchId: string,
  fallbackTitle: string
): Promise<boolean> => {
  const [row] = await getDb()
    .update(eveChat)
    .set({ titleStatus: "fallback" })
    .where(pendingTitle(ownerId, branchId, fallbackTitle))
    .returning({ id: eveChat.id });
  return Boolean(row);
};
