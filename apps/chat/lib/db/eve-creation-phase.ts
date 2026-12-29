import { and, eq, exists, sql } from "drizzle-orm";
import { getDb } from "./client";
import { eveConversation, eveDispatch } from "./schema";

// The committed dispatch claim is the durable transition from preparation
// to possible model usage, even if the process dies before saving a receipt.
export const creationDispatched = () =>
  exists(
    getDb()
      .select({ id: eveDispatch.operationId })
      .from(eveDispatch)
      .where(
        and(
          eq(eveDispatch.ownerId, eveConversation.ownerId),
          eq(eveDispatch.branchId, eveConversation.id),
          eq(eveDispatch.operationId, eveConversation.id),
          eq(eveDispatch.kind, "create")
        )
      )
  );

export const creationPhase = async (
  ownerId: string,
  branchId: string
): Promise<"preparing" | "dispatching" | "uncertain" | "bound"> => {
  const [row] = await getDb()
    .select({
      state: eveConversation.state,
      dispatched: sql<boolean>`${creationDispatched()}`,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.id, branchId)
      )
    );
  if (row?.state === "bound") {
    return "bound";
  }
  if (
    row === undefined ||
    (row.state !== "creating" && row.state !== "uncertain")
  ) {
    throw new Error("Conversation is unavailable.");
  }
  if (!row.dispatched) {
    return "preparing";
  }
  return row.state === "uncertain" ? "uncertain" : "dispatching";
};
