import { chat } from "@/integrations/chat/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "./client";
import { eveConversation, eveFileReference, eveStoredFile } from "./schema";

const FIRST_ROW_INDEX = 0;
const SINGLE_ROW_LIMIT = 1;

/**
 * Recheck durable access on every download, including URLs disclosed by old shares.
 * @param {string} key - Storage key requested by the download.
 * @param {string | undefined} ownerId - Signed-in owner, when the request is authenticated.
 * @returns {Promise<{ allowed: boolean; managed: boolean }>} Access decision and whether the key is managed by EVE.
 */
export const canReadEveFile = async (
  key: string,
  ownerId?: string
): Promise<{ allowed: boolean; managed: boolean }> => {
  const fileRows = await getDb()
    .select()
    .from(eveStoredFile)
    .where(eq(eveStoredFile.key, key));
  const file = fileRows.at(FIRST_ROW_INDEX);
  if (!file) {
    return { allowed: true, managed: false };
  }
  if (file.state !== "active") {
    return { allowed: false, managed: true };
  }
  if (file.ownerId === ownerId) {
    return { allowed: true, managed: true };
  }
  const [reference] = await getDb()
    .select({ key: eveFileReference.key })
    .from(eveFileReference)
    .innerJoin(
      eveConversation,
      eq(eveConversation.id, eveFileReference.branchId)
    )
    .where(
      and(
        eq(eveFileReference.key, key),
        eq(eveConversation.state, "bound"),
        sql`(${eveConversation.ownerId} = ${ownerId ?? null} or ${chat.publicReadFilter()})`
      )
    )
    .limit(SINGLE_ROW_LIMIT);
  return { allowed: Boolean(reference), managed: true };
};
