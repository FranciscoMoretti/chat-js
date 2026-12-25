import { and, eq } from "drizzle-orm";
import { chat } from "@/integrations/chat/server";
import type { ResolveToolFile } from "@/lib/eve/shared-messages";
import type { Database } from "./client";
import { getDb } from "./client";
import { eveFileReference, eveStoredFile } from "./schema";

/** Capture references under the same owner and branch as the transcript. */
export const publishedToolFiles = async (
  ownerId: string,
  branchId: string,
  sessionId: string,
  database: Pick<Database, "select"> = getDb()
): Promise<ResolveToolFile> => {
  const rows = await database
    .select({ key: eveFileReference.key })
    .from(eveFileReference)
    .innerJoin(eveStoredFile, eq(eveFileReference.key, eveStoredFile.key))
    .where(
      and(
        eq(eveFileReference.ownerId, ownerId),
        eq(eveFileReference.branchId, branchId),
        eq(eveStoredFile.ownerId, ownerId),
        eq(eveStoredFile.state, "active")
      )
    );
  const keys = new Set(rows.map((row) => row.key));
  return (part) => {
    const key = chat.publishedToolFile({ ...part, branchId, sessionId });
    return key !== undefined && keys.has(key) ? key : undefined;
  };
};
