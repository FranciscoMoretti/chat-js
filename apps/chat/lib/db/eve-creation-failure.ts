import { and, eq, inArray } from "drizzle-orm";
import { EveForkBoundaryError } from "@/lib/eve/fork-boundary-error";
import { getDb } from "./client";
import { eveConversation, eveFileReference } from "./schema";
import { EveWorkspaceBusyError } from "./eve-workspace-turns";

export const markEveCreationFailure = async (
  branchId: string,
  error: unknown
): Promise<void> => {
  if (error instanceof EveWorkspaceBusyError) {
    // No native call was made; retain the immutable reservation for retry.
    return;
  }
  const rejected = error instanceof EveForkBoundaryError;
  await getDb().transaction(async (tx) => {
    const changed = await tx
      .update(eveConversation)
      .set({
        state: rejected ? "deleted" : "uncertain",
      })
      .where(
        and(
          eq(eveConversation.id, branchId),
          inArray(eveConversation.state, ["creating", "uncertain"])
        )
      )
      .returning({ id: eveConversation.id });
    if (rejected && changed.length > 0) {
      // A rejected boundary has no native dispatch or allocation. Remove only
      // this reservation's references; workspace retention is independent.
      await tx
        .delete(eveFileReference)
        .where(eq(eveFileReference.branchId, branchId));
    }
  });
};
