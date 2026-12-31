import { z } from "zod";
import {
  bindAcceptedEveCreation,
  readEveSessionMapping,
} from "../../db/eve-session-binding";
import { EveSessionMappingError } from "../session-mapping-error";

const bindingRequest = z.strictObject({
  ownerId: z.string().regex(/^\S+$/u),
  sessionId: z.string().regex(/^[A-Za-z0-9_-]+$/u),
  reservationId: z.uuid().optional(),
  deliveryId: z.string().regex(/^\S+$/u).optional(),
});

/** Only the trusted worker's initial delivery can bind a pending reservation. */
export const confirmChatBinding = async (
  input: unknown,
  signal?: AbortSignal
): Promise<
  | { branchId: string; ownerId: string; sessionId: string }
  | { code: EveSessionMappingError["code"] }
> => {
  const { ownerId, sessionId, reservationId, deliveryId } =
    bindingRequest.parse(input);
  signal?.throwIfAborted();
  const row = await readEveSessionMapping(
    reservationId === undefined ? { sessionId } : { reservationId }
  );
  if (row === null) {
    return {
      code:
        reservationId === undefined ? "identity_pending" : "identity_missing",
    };
  }
  if (row.ownerId !== ownerId) {
    return { code: "owner_mismatch" };
  }
  if (row.state === "deleting" || row.state === "deleted") {
    return { code: "identity_deleted" };
  }
  if (row.state === "bound") {
    return row.sessionId === sessionId
      ? { branchId: row.id, ownerId, sessionId }
      : { code: "binding_conflict" };
  }
  if (row.sessionId !== null) {
    return { code: "binding_conflict" };
  }
  // Copies must finish through their own resource journal. Children can
  // only look up an existing root binding, never claim a reservation.
  if (
    row.creationKind === "copy" ||
    reservationId === undefined ||
    deliveryId === undefined
  ) {
    return { code: "identity_pending" };
  }
  signal?.throwIfAborted();
  try {
    // The transaction rechecks ownership, live state and both journal identities.
    await bindAcceptedEveCreation(ownerId, row.id, sessionId, deliveryId);
  } catch (error) {
    if (error instanceof EveSessionMappingError) {
      return { code: error.code };
    }
    throw error;
  }
  return { branchId: row.id, ownerId, sessionId };
};
