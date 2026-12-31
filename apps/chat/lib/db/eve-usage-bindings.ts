import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { getDb } from "./client";
import { creationDispatched } from "./eve-creation-phase";
import { eveConversation } from "./schema";

type ConversationRow = typeof eveConversation.$inferSelect;

export const listEveUsageBindings = async (
  ownerId: string,
  sweepDue = true
): Promise<Pick<ConversationRow, "id" | "sessionId" | "state">[]> =>
  await getDb()
    .select({
      id: eveConversation.id,
      sessionId: eveConversation.sessionId,
      state: eveConversation.state,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.recoveryEnabled, true),
        ne(eveConversation.state, "deleted"),
        sweepDue
          ? undefined
          : or(
              ne(eveConversation.state, "bound"),
              isNull(eveConversation.sessionId),
              eq(eveConversation.sessionId, "")
            ),
        // A preparation without a claim cannot have produced native usage.
        or(
          ne(eveConversation.creationKind, "message"),
          inArray(eveConversation.state, ["bound", "deleting"]),
          isNotNull(eveConversation.sessionId),
          creationDispatched()
        )
      )
    );
