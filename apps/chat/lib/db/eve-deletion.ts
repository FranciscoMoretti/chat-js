import { lockEveFamilies } from "./eve-family-lock";
import { chat } from "@/integrations/chat/server";
import { checkDeletedWorkspaceMemberships } from "@/lib/db/eve-workspace-deletion";
import { eveDeletionScope } from "./eve-deletion-scope";
import { CreationConflictError } from "@/chatjs/core/chat/contracts";
import { and, eq, exists, inArray, or, sql } from "drizzle-orm";
import type { QueryPromise } from "drizzle-orm/query-promise";

import type { Database } from "./client";
import { getDb } from "./client";
import {
  eveChat,
  eveDispatch,
  eveConversation,
  eveFileReference,
  eveSubagentSession,
} from "./schema";

const SINGLE_MATCH_LIMIT = 1;
const EMPTY_FAMILY_SIZE = 0;
type DeletionTransaction = Readonly<
  Pick<Database, "select" | "execute" | "delete" | "update">
>;

/** Select the requested root or joined member while retaining the owner filter.
 * @param {string} ownerId - Owner required for either identity alternative.
 * @param {string} branchId - Root chat ID or joined member conversation ID.
 * @returns {ReturnType<typeof and>} Native Drizzle owner-and-identity predicate, with the root alternative evaluated before the member alternative.
 */
const ownerVisibleEveIdentityCondition = (
  ownerId: string,
  branchId: string
): ReturnType<typeof and> =>
  and(
    eq(eveChat.ownerId, ownerId),
    or(eq(eveChat.id, branchId), eq(eveConversation.id, branchId))
  );

/** Require an identity before looking up or mutating its conversation family.
 * @param {Readonly<{ chatId: typeof eveChat.$inferSelect.id }> | undefined} identity - First owner-filtered identity row, absent when the native query found no match.
 * @returns {Readonly<{ chatId: typeof eveChat.$inferSelect.id }>} The same identity object; throws before family reads when it is absent.
 */
const requireEveDeletionIdentity = (
  identity: Readonly<{ chatId: typeof eveChat.$inferSelect.id }> | undefined
): Readonly<{ chatId: typeof eveChat.$inferSelect.id }> => {
  if (!identity) {
    throw new Error("Conversation identity is unavailable.");
  }
  return identity;
};

/** Require every member to have entered deletion before final tombstoning.
 * @param {readonly Readonly<Pick<typeof eveConversation.$inferSelect, "state">>[]} family - Native conversation state readers for the owner-visible family.
 * @returns {void} Rejects an empty family or the first member outside deleting/deleted; reads no member IDs.
 */
const assertEveFamilyPendingDeletion = (
  family: readonly Readonly<
    Pick<typeof eveConversation.$inferSelect, "state">
  >[]
): void => {
  if (
    family.length === EMPTY_FAMILY_SIZE ||
    family.some(
      (row: Readonly<Pick<typeof eveConversation.$inferSelect, "state">>) =>
        row.state !== "deleting" && row.state !== "deleted"
    )
  ) {
    throw new Error("The entire conversation family must be pending deletion.");
  }
};

/** Read the owner-filtered root/member identity before family finalization.
 * @param {Readonly<Pick<Database, "select">>} query - Existing transaction select capability, used with its original receiver.
 * @param {string} ownerId - Owner required by the joined identity predicate.
 * @param {string} routeId - Root chat ID or joined member conversation ID.
 * @returns {QueryPromise<readonly ({ readonly chatId: typeof eveChat.$inferSelect.id } | undefined)[]>} Original native query object; an empty result has no first row.
 */
const readOwnedEveDeletionIdentity = (
  query: Readonly<Pick<Database, "select">>,
  ownerId: string,
  routeId: string
): QueryPromise<
  readonly ({ readonly chatId: typeof eveChat.$inferSelect.id } | undefined)[]
> =>
  query
    .select({ chatId: eveChat.id })
    .from(eveChat)
    .leftJoin(
      eveConversation,
      and(
        eq(eveConversation.chatId, eveChat.id),
        eq(eveConversation.ownerId, eveChat.ownerId),
        eq(eveConversation.id, routeId)
      )
    )
    .where(ownerVisibleEveIdentityCondition(ownerId, routeId));

/** Read the first owner-visible identity and joined member state for a deletion receipt.
 * @param {Readonly<Pick<Database, "select">>} query - Existing select capability, forwarded without cloning or rebinding.
 * @param {string} ownerId - Owner required by the joined identity predicate.
 * @param {string} branchId - Root chat ID or joined member conversation ID.
 * @returns {QueryPromise<readonly ({ readonly chatId: typeof eveChat.$inferSelect.id; readonly state: typeof eveConversation.$inferSelect.state | null } | undefined)[]>} Original native query object; an empty result has no first row.
 */
const readOwnedEveDeletionReceipt = (
  query: Readonly<Pick<Database, "select">>,
  ownerId: string,
  branchId: string
): QueryPromise<
  readonly (
    | {
        readonly chatId: typeof eveChat.$inferSelect.id;
        readonly state: typeof eveConversation.$inferSelect.state | null;
      }
    | undefined
  )[]
> =>
  query
    .select({
      chatId: eveChat.id,
      state: eveConversation.state,
    })
    .from(eveChat)
    .leftJoin(
      eveConversation,
      and(
        eq(eveConversation.chatId, eveChat.id),
        eq(eveConversation.ownerId, eveChat.ownerId),
        eq(eveConversation.id, branchId)
      )
    )
    .where(ownerVisibleEveIdentityCondition(ownerId, branchId))
    .limit(SINGLE_MATCH_LIMIT);

/** Read the owner-visible member state when a root receipt has no joined member state.
 * @param {Readonly<Pick<Database, "select">>} query - Existing select capability.
 * @param {string} ownerId - Owner required by the member-state predicate.
 * @param {Readonly<{ chatId: typeof eveChat.$inferSelect.id }>} row - Same root identity object; chatId is read only at the original predicate position.
 * @returns {QueryPromise<readonly (Readonly<Pick<typeof eveConversation.$inferSelect, "state">> | undefined)[]>} Original native query object; an empty result has no first row.
 */
const readOwnedEveDeletionMemberState = (
  query: Readonly<Pick<Database, "select">>,
  ownerId: string,
  row: Readonly<{ chatId: typeof eveChat.$inferSelect.id }>
): QueryPromise<
  readonly (
    | Readonly<Pick<typeof eveConversation.$inferSelect, "state">>
    | undefined
  )[]
> =>
  query
    .select({ state: eveConversation.state })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.chatId, row.chatId),
        eq(eveConversation.ownerId, ownerId)
      )
    );

/**
 * Fences every conversation in the selected logical chat for deletion.
 * The returned session IDs can then be retired before physical purge.
 * @param {string} ownerId - Owner of the selected conversation or chat.
 * @param {string} id - Conversation or logical chat ID used to find the family.
 * @returns {Promise<{ conversations: Array<Pick<typeof eveConversation.$inferSelect, "id" | "sessionId">>; rootId: string } | null>} The chat root and fenced conversation IDs, or null when no owned record matches.
 * @throws {CreationConflictError} when creation recovery is still in progress.
 */
export const beginEveConversationDeletion = async (
  ownerId: string,
  id: string
): Promise<{
  conversations: Pick<
    typeof eveConversation.$inferSelect,
    "id" | "sessionId"
  >[];
  rootId: string;
} | null> =>
  await getDb().transaction(
    async (
      tx: DeletionTransaction
    ): ReturnType<typeof beginEveConversationDeletion> => {
      await lockEveFamilies(tx, [ownerId]);
      const [source] = await tx
        .select({ chatId: eveChat.id })
        .from(eveChat)
        .leftJoin(
          eveConversation,
          and(
            eq(eveConversation.chatId, eveChat.id),
            eq(eveConversation.ownerId, eveChat.ownerId),
            eq(eveConversation.id, id)
          )
        )
        .where(
          and(
            eq(eveChat.ownerId, ownerId),
            or(eq(eveChat.id, id), eq(eveConversation.id, id))
          )
        );
      if (source === undefined) {
        return null;
      }
      const familyCondition = eveDeletionScope(ownerId, id);
      const family = await tx
        .select()
        .from(eveConversation)
        .where(familyCondition)
        .orderBy(eveConversation.id);
      // The app journal commits under this same owner lock before any native
      // call. A creating/deleting row with no journal/binding can skip native cleanup,
      // but remains deleting through resource cleanup. Dispatched uncertainty stays fenced.
      const dispatched = await tx
        .select({ branchId: eveDispatch.branchId })
        .from(eveDispatch)
        .where(
          and(
            eq(eveDispatch.ownerId, ownerId),
            inArray(
              eveDispatch.branchId,
              family.map((row) => row.id)
            )
          )
        );
      const dispatchedIds = new Set(dispatched.map((row) => row.branchId));
      const undispatched = new Set(
        family
          .filter(
            (row) =>
              ["creating", "deleting"].includes(row.state) &&
              row.sessionId === null &&
              !dispatchedIds.has(row.id)
          )
          .map((row) => row.id)
      );
      if (
        family.some(
          (row) =>
            row.state === "uncertain" ||
            (row.state === "creating" && !undispatched.has(row.id))
        )
      ) {
        throw new CreationConflictError(
          "Finish recovering conversation creation before deleting this conversation."
        );
      }
      await chat.onFenceConversations(tx, ownerId, family);
      // Document writers hold this same lock through their commit. Once the fence
      // commits, later writers fail their bound-conversation check.
      for (const row of family) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Family deletion must acquire each eve-document advisory lock before changing bound rows to deleting; document writers hold these locks through commit.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`eve-document:${row.id}`}, 0))`
        );
      }
      const conversations = await tx
        .update(eveConversation)
        .set({ state: "deleting", visibility: "private" })
        .where(
          and(
            familyCondition,
            inArray(eveConversation.state, ["creating", "bound", "deleting"])
          )
        )
        .returning({
          id: eveConversation.id,
          sessionId: eveConversation.sessionId,
        });
      return {
        conversations: conversations
          .filter((row) => !undispatched.has(row.id))
          .toSorted((left, right) => left.id.localeCompare(right.id)),
        rootId: id,
      };
    }
  );

/**
 * Final application stage. The internal coordinator must confirm native payload,
 * sandbox and file removal before calling this; this is not a deletion endpoint.
 * Keep identity tombstones for replay protection and leave accounting intact.
 * @param {string} ownerId - Owner whose family lock and every identity predicate fence this transaction.
 * @param {string} routeId - Root chat ID or member conversation ID resolving the family to tombstone.
 * @returns {Promise<void>} Resolves after the application tombstone transaction commits; rejects for a missing identity, a family outside deletion, or remaining sandbox/application content.
 */
const completeEveConversationDeletion = async (
  ownerId: string,
  routeId: string
): Promise<void> => {
  await getDb().transaction(async (tx: DeletionTransaction) => {
    await lockEveFamilies(tx, [ownerId]);
    const [queriedIdentity] = await readOwnedEveDeletionIdentity(
      tx,
      ownerId,
      routeId
    );
    const identity = requireEveDeletionIdentity(queriedIdentity);
    const condition = and(
      eq(eveConversation.ownerId, ownerId),
      eveDeletionScope(ownerId, routeId)
    );
    const family = await tx.select().from(eveConversation).where(condition);
    assertEveFamilyPendingDeletion(family);
    await chat.onFenceConversations(tx, ownerId, family);
    const ids = family.map(
      (row: Readonly<Pick<typeof eveConversation.$inferSelect, "id">>) => row.id
    );
    await checkDeletedWorkspaceMemberships(ownerId, ids, tx);

    const contentTables = [eveFileReference];
    // Only existence matters: check the fenced family's content in one snapshot.
    const remaining = await tx
      .select({ id: eveConversation.id })
      .from(eveConversation)
      .where(
        and(
          inArray(eveConversation.id, ids),
          or(
            ...contentTables.map((table) =>
              exists(
                tx
                  .select({ branchId: table.branchId })
                  .from(table)
                  .where(eq(table.branchId, eveConversation.id))
              )
            )
          )
        )
      )
      .limit(SINGLE_MATCH_LIMIT);
    if (remaining.length > EMPTY_FAMILY_SIZE) {
      throw new Error("Application content cleanup is incomplete.");
    }
    await tx
      .delete(eveSubagentSession)
      .where(inArray(eveSubagentSession.branchId, ids));
    await chat.onDeleteConversations(tx, {
      branchIds: ids,
      sessionIds: family.flatMap((row) =>
        row.sessionId === null ? [] : [row.sessionId]
      ),
    });
    await tx
      .update(eveConversation)
      .set({
        firstMessage: "",
        initialContentHash: null,
        initialModelId: null,
        initialRequest: null,
        initialSeed: null,
        state: "deleted",
        visibility: "private",
      })
      .where(condition);
    const survivors = await tx
      .select({ id: eveConversation.id })
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.ownerId, ownerId),
          eq(eveConversation.chatId, identity.chatId),
          inArray(eveConversation.state, ["bound", "creating", "uncertain"])
        )
      )
      .orderBy(eveConversation.createdAt, eveConversation.id)
      .limit(1);
    const survivor = survivors.at(0);
    if (survivor) {
      await tx
        .update(eveChat)
        .set({ activeBranchId: survivor.id })
        .where(
          and(
            eq(eveChat.id, identity.chatId),
            eq(eveChat.ownerId, ownerId),
            inArray(eveChat.activeBranchId, ids)
          )
        );
    } else {
      await chat.onDelete(tx, identity.chatId);
      await tx
        .update(eveChat)
        .set({
          activeBranchId: null,
          isPinned: false,
          title: "",
          titleStatus: "fallback",
        })
        .where(
          and(eq(eveChat.id, identity.chatId), eq(eveChat.ownerId, ownerId))
        );
    }
  });
};

interface EveDeletionState {
  chatId: typeof eveChat.$inferSelect.id;
  rootId: typeof eveChat.$inferSelect.id;
  state: typeof eveConversation.$inferSelect.state;
}

/** Read an owner-visible lookup scope and its logical chat, including identity tombstones.
 * @param {string} ownerId - Owner required by both identity and member queries.
 * @param {string} branchId - Root chat ID or member conversation ID to inspect.
 * @returns {Promise<EveDeletionState | null>} Root identity and state, or no receipt when the owner has no matching identity or member.
 */
const getEveDeletionState = async (
  ownerId: string,
  branchId: string
): Promise<EveDeletionState | null> => {
  const [row] = await readOwnedEveDeletionReceipt(getDb(), ownerId, branchId);
  if (!row) {
    return null;
  }
  if (row.state) {
    return { chatId: row.chatId, rootId: branchId, state: row.state };
  }
  const members = await readOwnedEveDeletionMemberState(getDb(), ownerId, row);
  const states = members.flatMap((member) => (member ? [member.state] : []));
  if (states.length === 0) {
    return null;
  }
  const active = states.find(
    (state) => state !== "deleted" && state !== "deleting"
  );
  const state =
    active ?? (states.includes("deleting") ? "deleting" : "deleted");
  return { chatId: row.chatId, rootId: branchId, state };
};

export { completeEveConversationDeletion, getEveDeletionState };
