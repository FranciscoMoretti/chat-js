import { and, asc, eq, gt, isNotNull, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { eveConversation } from "@/lib/db/schema";

const PAGE_SIZE = 50;

/**
 * Operator commands only. Recheck each binding at read and write time.
 * @yields {{branchId:string, ownerId:string, sessionId:string}} Bound branch identities across all owners in branch ID order.
 */
export const scanBoundConversations = async function* scanBoundConversations() {
  let cursor: string | undefined;
  while (true) {
    // oxlint-disable-next-line no-await-in-loop -- Each page starts after the previous page's last branch.
    const rows = await db
      .select({
        branchId: eveConversation.id,
        ownerId: eveConversation.ownerId,
        sessionId: eveConversation.sessionId,
      })
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.state, "bound"),
          isNotNull(eveConversation.sessionId),
          ne(eveConversation.sessionId, ""),
          cursor === undefined ? undefined : gt(eveConversation.id, cursor)
        )
      )
      .orderBy(asc(eveConversation.id))
      .limit(PAGE_SIZE);
    for (const { branchId, ownerId, sessionId } of rows) {
      cursor = branchId;
      if (sessionId !== null) {
        yield { branchId, ownerId, sessionId };
      }
    }
    if (rows.length < PAGE_SIZE) {
      return;
    }
  }
};
