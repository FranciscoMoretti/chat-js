import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { and, asc, desc, eq, exists, inArray, lt, or, sql } from "drizzle-orm";
import { getDb } from "./client";
import { ownedBranches } from "./owned-branches";
import { eveChat, eveConversation } from "./schema";

// Creation reservations remain readable for recovery; deleting transcripts do not.
export const visibleConversation = inArray(eveConversation.state, [
  "creating",
  "bound",
  "uncertain",
]);

const metadata = { title: eveChat.title, updatedAt: eveChat.updatedAt };

/** One result per chat with a bound branch. Prefer its active branch when still visible. */
export const ownedChats = (ownerId: string) => {
  const branches = ownedBranches(ownerId);
  const preferred = getDb()
    .select({ branchId: branches.branchId, chatId: branches.chatId })
    .from(branches)
    .where(eq(branches.chatId, eveChat.id))
    .orderBy(
      desc(eq(branches.branchId, eveChat.activeBranchId)),
      asc(branches.createdAt),
      asc(branches.branchId)
    )
    .limit(1)
    .as("preferred_branch");
  return getDb()
    .select({
      ...metadata,
      chatId: preferred.chatId,
      branchId: preferred.branchId,
    })
    .from(eveChat)
    .innerJoinLateral(preferred, sql`true`)
    .where(eq(eveChat.ownerId, ownerId))
    .as("owned_chats");
};

/** One row per bound branch, so a message or file opens at its original location. */
export const ownedChatBranches = (ownerId: string) => {
  const branches = ownedBranches(ownerId);
  return getDb()
    .select({
      ...metadata,
      chatId: branches.chatId,
      branchId: branches.branchId,
    })
    .from(branches)
    .innerJoin(eveChat, eq(eveChat.id, branches.chatId))
    .where(eq(eveChat.ownerId, ownerId))
    .as("owned_chat_branches");
};

/** Route IDs can identify a chat or a branch. Membership reads include pending
 * creation and recovery. Metadata writes always require a bound branch. */
export const ownedChatForRoute = (
  ownerId: string,
  routeId: string,
  access: "membership" | "bound"
) => {
  const member = getDb()
    .select({ one: sql`1` })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.chatId, eveChat.id),
        eq(eveConversation.ownerId, ownerId),
        access === "bound"
          ? eq(eveConversation.state, "bound")
          : visibleConversation
      )
    );
  const route = getDb()
    .select({ id: eveConversation.chatId })
    .from(eveConversation)
    .where(
      and(eq(eveConversation.id, routeId), eq(eveConversation.ownerId, ownerId))
    );
  return getDb()
    .select({ chatId: eveChat.id })
    .from(eveChat)
    .where(
      and(
        eq(eveChat.ownerId, ownerId),
        or(eq(eveChat.id, routeId), inArray(eveChat.id, route)),
        exists(member)
      )
    )
    .as("owned_chat");
};

export const recordEveConversationActivity = async (
  ownerId: string,
  sessionId: string,
  at: ReadonlyNativeSurface<Date>
): Promise<void> => {
  await getDb()
    .update(eveChat)
    .set({ updatedAt: at })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.sessionId, sessionId),
        eq(eveChat.id, eveConversation.chatId),
        eq(eveChat.ownerId, ownerId),
        visibleConversation,
        lt(eveChat.updatedAt, at)
      )
    );
};
