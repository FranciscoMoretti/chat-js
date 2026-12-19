import { and, asc, desc, eq, exists, inArray, or, sql } from "drizzle-orm";
import { db } from "./client";
import { ownedBranches } from "./owned-branches";
import { eveChat, eveConversation } from "./schema";

const metadata = { title: eveChat.title, updatedAt: eveChat.updatedAt };

/** One result per chat with a bound branch. Prefer its active branch when still visible. */
export const ownedChats = (ownerId: string) => {
  const branches = ownedBranches(ownerId);
  const preferred = db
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
  return db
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
  return db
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
  const member = db
    .select({ one: sql`1` })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.chatId, eveChat.id),
        eq(eveConversation.ownerId, ownerId),
        access === "bound"
          ? eq(eveConversation.state, "bound")
          : inArray(eveConversation.state, ["creating", "bound", "uncertain"])
      )
    );
  const route = db
    .select({ id: eveConversation.chatId })
    .from(eveConversation)
    .where(
      and(eq(eveConversation.id, routeId), eq(eveConversation.ownerId, ownerId))
    );
  return db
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
