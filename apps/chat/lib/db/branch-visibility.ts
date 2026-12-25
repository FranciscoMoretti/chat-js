import { and, eq } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { getDb } from "./client";
import { eveChat, eveConversation } from "./schema";

export const publicBranchFilter = () =>
  eq(eveConversation.visibility, "public");

// The file reader uses the composed grant too. A different grant cannot turn
// a private branch into a public transcript.
export const getPublicBranch = async (id: string, grant: SQL) => {
  const rows = await getDb()
    .select({
      id: eveConversation.id,
      ownerId: eveConversation.ownerId,
      sessionId: eveConversation.sessionId,
      firstMessage: eveConversation.firstMessage,
      title: eveChat.title,
    })
    .from(eveConversation)
    .innerJoin(
      eveChat,
      and(
        eq(eveChat.id, eveConversation.chatId),
        eq(eveChat.ownerId, eveConversation.ownerId)
      )
    )
    .where(
      and(
        eq(eveConversation.id, id),
        eq(eveConversation.state, "bound"),
        publicBranchFilter(),
        grant
      )
    );
  return rows.at(0);
};

const visibleToOwner = (ownerId: string, id: string) =>
  and(
    eq(eveConversation.id, id),
    eq(eveConversation.ownerId, ownerId),
    eq(eveConversation.state, "bound")
  );

export const getBranchVisibility = async (ownerId: string, id: string) => {
  const rows = await getDb()
    .select({ id: eveConversation.id, visibility: eveConversation.visibility })
    .from(eveConversation)
    .where(visibleToOwner(ownerId, id));
  return rows.at(0);
};

export const setBranchVisibility = async (
  ownerId: string,
  id: string,
  visibility: "private" | "public"
) => {
  const rows = await getDb()
    .update(eveConversation)
    .set({ visibility })
    .where(visibleToOwner(ownerId, id))
    .returning({ id: eveConversation.id });
  return rows.at(0);
};
