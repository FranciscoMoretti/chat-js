import { creationDispatched } from "./eve-creation-phase";
import { and, eq, inArray, isNull, isNotNull, not } from "drizzle-orm";
import { EveCopyNotReadyError } from "@/lib/eve/copy-transcript";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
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
  const unavailable = error instanceof EveCopyNotReadyError;
  const rejected = unavailable || error instanceof EveForkBoundaryError;
  const retired = await getDb().transaction(async (tx) => {
    const changed = await tx
      .update(eveConversation)
      .set({
        state: rejected ? "deleted" : "uncertain",
      })
      .where(
        and(
          eq(eveConversation.id, branchId),
          inArray(eveConversation.state, ["creating", "uncertain"]),
          // Fork dispatch requires a committed seed. A concurrent retry may
          // have captured one since this attempt released the source locks.
          rejected
            ? and(
                not(creationDispatched()),
                isNotNull(eveConversation.parentBranchId),
                isNull(eveConversation.initialSeed),
                isNull(eveConversation.sessionId)
              )
            : creationDispatched()
        )
      )
      .returning({ id: eveConversation.id });
    if (rejected && changed.length > 0) {
      // A rejected fork has no native dispatch or allocation. Remove only
      // this reservation's references; workspace retention is independent.
      await tx
        .delete(eveFileReference)
        .where(eq(eveFileReference.branchId, branchId));
      return true;
    }
    return false;
  });
  if (unavailable && retired) {
    throw new CreationRejectedError(
      "This chat isn’t ready for a new version. Try again in a moment.",
      "fork_source_not_ready"
    );
  }
};
