import { creationDispatched } from "./eve-creation-phase";
import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { EveSessionMappingError } from "@/lib/eve/session-mapping-error";
import { getDb } from "./client";
import type { Database } from "./client";
import { eveChat, eveConversation, eveDispatch } from "./schema";

type BindingTransaction = Readonly<
  Pick<Database, "execute" | "select" | "update">
>;

const FIRST_RESULT_INDEX = 0;
const SINGLE_MATCH_LIMIT = 1;
type ConversationRow = typeof eveConversation.$inferSelect;
export type BoundConversation = Pick<ConversationRow, "id"> & {
  sessionId: string;
};

const getBoundEveConversationForSession = async (
  ownerId: string,
  sessionId: string
): Promise<Pick<ConversationRow, "id" | "recoveryEnabled"> | null> => {
  const rows = await getDb()
    .select({
      id: eveConversation.id,
      recoveryEnabled: eveConversation.recoveryEnabled,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.sessionId, sessionId),
        eq(eveConversation.state, "bound")
      )
    )
    .limit(SINGLE_MATCH_LIMIT);
  return rows[FIRST_RESULT_INDEX] ?? null;
};

/**
 * Internal mapping lookup includes tombstones so deletion cannot look like pending delivery.
 * @param {Readonly<{ reservationId: string } | { sessionId: string }>} identity - Exact reservation or native session whose durable mapping is inspected.
 * @returns {Promise<Pick<ConversationRow, "creationKind" | "id" | "ownerId" | "sessionId" | "state" | "parentBranchId"> | null>} The durable identity and state, including tombstones, or null when no mapping exists.
 */
const readEveSessionMapping = async (
  identity: Readonly<{ reservationId: string } | { sessionId: string }>
): Promise<Pick<
  ConversationRow,
  "creationKind" | "id" | "ownerId" | "sessionId" | "state" | "parentBranchId"
> | null> => {
  const [row] = await getDb()
    .select({
      creationKind: eveConversation.creationKind,
      parentBranchId: eveConversation.parentBranchId,
      id: eveConversation.id,
      ownerId: eveConversation.ownerId,
      sessionId: eveConversation.sessionId,
      state: eveConversation.state,
    })
    .from(eveConversation)
    .where(
      "reservationId" in identity
        ? eq(eveConversation.id, identity.reservationId)
        : eq(eveConversation.sessionId, identity.sessionId)
    );
  return row ?? null;
};

const ownsEveSession = async (
  ownerId: string,
  sessionId: string
): Promise<boolean> =>
  Boolean(await getBoundEveConversationForSession(ownerId, sessionId));
const listEveOwnerBindings = async (
  ownerId: string
): Promise<
  Pick<ConversationRow, "id" | "sessionId" | "state" | "usageStreamIndex">[]
> =>
  await getDb()
    .select({
      id: eveConversation.id,
      sessionId: eveConversation.sessionId,
      state: eveConversation.state,
      usageStreamIndex: eveConversation.usageStreamIndex,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.recoveryEnabled, true),
        ne(eveConversation.state, "deleted"),
        // A preparation without a claim cannot have produced native usage.
        or(
          ne(eveConversation.creationKind, "message"),
          inArray(eveConversation.state, ["bound", "deleting"]),
          isNotNull(eveConversation.sessionId),
          creationDispatched()
        )
      )
    );
/**
 * Internal cleanup only; does not grant browser or conversation access.
 * @param {string} ownerId - Owner whose deleting session mapping is inspected.
 * @param {string} sessionId - Native session being removed by internal cleanup.
 * @returns {Promise<Pick<ConversationRow, "id"> | null>} The deleting conversation identity, or null when no owned deleting mapping exists.
 */
const getDeletingEveConversationForSession = async (
  ownerId: string,
  sessionId: string
): Promise<Pick<ConversationRow, "id"> | null> => {
  const [row] = await getDb()
    .select({ id: eveConversation.id })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.sessionId, sessionId),
        eq(eveConversation.state, "deleting")
      )
    )
    .limit(SINGLE_MATCH_LIMIT);
  return row ?? null;
};

export const bindConversationSession = async (
  tx: BindingTransaction,
  ownerId: string,
  reservationId: string,
  sessionId: string
): Promise<BoundConversation> => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`eve-binding:${sessionId}`}, 0))`
  );
  const [sessionBinding] = await tx
    .select({ id: eveConversation.id })
    .from(eveConversation)
    .where(eq(eveConversation.sessionId, sessionId));
  if (sessionBinding !== undefined && sessionBinding.id !== reservationId) {
    throw new EveSessionMappingError("binding_conflict");
  }
  const [bound] = await tx
    .update(eveConversation)
    .set({ initialRequest: null, sessionId, state: "bound" })
    .where(
      and(
        eq(eveConversation.id, reservationId),
        eq(eveConversation.ownerId, ownerId),
        or(
          and(
            inArray(eveConversation.state, ["creating", "uncertain"]),
            isNull(eveConversation.sessionId)
          ),
          and(
            eq(eveConversation.state, "bound"),
            eq(eveConversation.sessionId, sessionId)
          )
        )
      )
    )
    .returning();
  if (!isNonEmptyString(bound?.sessionId)) {
    const [existing] = await tx
      .select()
      .from(eveConversation)
      .where(eq(eveConversation.id, reservationId));
    if (existing === undefined) {
      throw new EveSessionMappingError("identity_missing");
    }
    if (existing.ownerId !== ownerId) {
      throw new EveSessionMappingError("owner_mismatch");
    }
    if (existing.state === "deleting" || existing.state === "deleted") {
      throw new EveSessionMappingError("identity_deleted");
    }
    throw new EveSessionMappingError("binding_conflict");
  }
  await tx
    .update(eveChat)
    .set({
      activeBranchId: sql`coalesce(${eveChat.activeBranchId}, ${bound.id}::uuid)`,
      updatedAt: new Date(),
    })
    .where(and(eq(eveChat.id, bound.chatId), eq(eveChat.ownerId, ownerId)));
  return { id: bound.id, sessionId: bound.sessionId };
};

/** Bind the native first-turn delivery and its exact create journal atomically. */
const bindAcceptedEveCreation = async (
  ownerId: string,
  reservationId: string,
  sessionId: string,
  deliveryId: string
): Promise<BoundConversation> =>
  await getDb().transaction(async (tx: BindingTransaction) => {
    const bound = await bindConversationSession(
      tx,
      ownerId,
      reservationId,
      sessionId
    );
    const [journal] = await tx
      .update(eveDispatch)
      .set({ deliveryId, sessionId })
      .where(
        and(
          eq(eveDispatch.ownerId, ownerId),
          eq(eveDispatch.operationId, reservationId),
          eq(eveDispatch.branchId, reservationId),
          eq(eveDispatch.kind, "create"),
          or(
            isNull(eveDispatch.sessionId),
            eq(eveDispatch.sessionId, sessionId)
          ),
          or(
            isNull(eveDispatch.deliveryId),
            eq(eveDispatch.deliveryId, deliveryId)
          )
        )
      )
      .returning();
    if (journal === undefined) {
      throw new EveSessionMappingError("binding_conflict");
    }
    return bound;
  });

export {
  bindAcceptedEveCreation,
  getBoundEveConversationForSession,
  getDeletingEveConversationForSession,
  listEveOwnerBindings,
  ownsEveSession,
  readEveSessionMapping,
};
