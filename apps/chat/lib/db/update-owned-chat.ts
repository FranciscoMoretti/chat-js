import { eq } from "drizzle-orm";
import type { Database } from "./client";
import { getDb } from "./client";
import { lockEveFamilies } from "./eve-family-lock";
import { ownedChatForRoute } from "./owned-chats";
import { eveChat } from "./schema";

/**
 * Coordinate metadata changes with core chat creation and deletion.
 * A chat or legacy conversation ID is accepted. Unavailable chats return null.
 * Callbacks return null before writing to reject; thrown failures roll back.
 */
export const updateOwnedChat = async <Result>(
  identity: { readonly ownerId: string; readonly chatId: string },
  mutate: (context: {
    readonly tx: Readonly<
      Pick<Database, "select" | "insert" | "update" | "delete">
    >;
    readonly chatId: string;
  }) => Promise<Result | null>
): Promise<Result | null> =>
  await getDb().transaction(async (tx) => {
    const { ownerId, chatId: routeId } = identity;
    await lockEveFamilies(tx, [ownerId]);
    const chats = ownedChatForRoute(ownerId, routeId, "bound");
    const [chat] = await tx.select({ id: chats.chatId }).from(chats);
    if (chat === undefined) {
      return null;
    }
    const result = await mutate({ tx, chatId: chat.id });
    if (result !== null) {
      await tx
        .update(eveChat)
        .set({ updatedAt: new Date() })
        .where(eq(eveChat.id, chat.id));
    }
    return result;
  });
