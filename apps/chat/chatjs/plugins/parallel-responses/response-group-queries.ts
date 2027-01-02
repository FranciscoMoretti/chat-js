import { rootChatId } from "@/chatjs/core/chat/contracts";
import { and, eq, exists, inArray, or, sql } from "drizzle-orm";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { createHash } from "node:crypto";

import { eveResponseGroupCandidates } from "./response-group-candidates";
import { eveResponseGroupInput } from "./response-group-input";
import {
  ownedBranches,
  retiredBranches,
  withConversationWrite,
} from "@/lib/db/owned-branches";
import type { Database } from "@/lib/db/client";
import { getDb } from "@/lib/db/client";
import { eveResponseGroup } from "./database/tables";
import type { z } from "zod";

const isNonemptyString = (value: string | null | undefined): value is string =>
  typeof value === "string" && value !== "";

type ResponseGroupTombstoneTransaction = Readonly<Pick<Database, "update">>;
type ResponseGroupWriteTransaction = Readonly<
  Pick<Database, "select" | "insert" | "update">
>;
type ResponseGroupRow = typeof eveResponseGroup.$inferSelect;
type ReservedResponseGroup = ReadonlyNativeSurface<
  Omit<ResponseGroupRow, "candidates" | "inputHash"> & {
    candidates: NonNullable<ResponseGroupRow["candidates"]>;
    inputHash: string;
  }
>;

type GroupInput = ReadonlyNativeSurface<z.infer<typeof eveResponseGroupInput>>;

const hash = (request: GroupInput): string =>
  createHash("sha256").update(JSON.stringify(request)).digest("hex");

// Core retains branch tombstones across plugin removal. A family deleted while
// this plugin was absent must stay retired when it is installed again.
const hasRetiredGroupMember = (ownerId: string) => {
  const retired = retiredBranches(ownerId);
  return sql<boolean>`${exists(
    getDb()
      .select({ id: retired.branchId })
      .from(retired)
      .where(
        or(
          eq(retired.branchId, eveResponseGroup.sourceBranchId),
          sql`${retired.operationId} = ANY(${eveResponseGroup.candidateOperationIds})`
        )
      )
  )}`;
};

const reserveGroupRow = async (
  tx: ResponseGroupWriteTransaction,
  ownerId: string,
  value: GroupInput
): Promise<ResponseGroupRow | undefined> => {
  const input = eveResponseGroupInput.parse(value);
  const inputHash = hash({ ...input, projectId: undefined });
  const condition = and(
    eq(eveResponseGroup.ownerId, ownerId),
    eq(eveResponseGroup.operationId, input.operationId)
  );
  const [record] = await tx
    .select({
      group: eveResponseGroup,
      retired: hasRetiredGroupMember(ownerId),
    })
    .from(eveResponseGroup)
    .where(condition);
  const existing = record?.group;
  if (existing?.deleted || record?.retired) {
    throw new Error("This response group has been deleted.");
  }
  if (existing !== undefined && existing.inputHash !== inputHash) {
    throw new Error(
      "This response group already has a different message, model order, tool selection, or source."
    );
  }

  const sourceId = input.fork?.branchId ?? null;
  if (sourceId !== null) {
    const branches = ownedBranches(ownerId);
    const [source] = await tx
      .select({ id: branches.branchId })
      .from(branches)
      .where(eq(branches.branchId, sourceId));
    if (source === undefined) {
      throw new Error("Source conversation not found or unavailable.");
    }
  }
  if (existing !== undefined) {
    return existing;
  }
  const candidates = eveResponseGroupCandidates(
    input.operationId,
    input.modelIds
  );
  const [group] = await tx
    .insert(eveResponseGroup)
    .values({
      id:
        sourceId === null ? rootChatId(ownerId, input.operationId) : undefined,
      candidateOperationIds: candidates.map(
        (candidate: Readonly<{ modelId: string; operationId: string }>) =>
          candidate.operationId
      ),
      candidates,
      inputHash,
      operationId: input.operationId,
      ownerId,
      sourceBranchId: sourceId,
    })
    .returning();
  return group;
};

const requireGroup = (
  result: ReadonlyNativeSurface<Awaited<ReturnType<typeof reserveGroupRow>>>
): ReservedResponseGroup => {
  if (!result) {
    throw new Error("Source conversation is unavailable.");
  }
  if (!(result.candidates && isNonemptyString(result.inputHash))) {
    throw new Error("Response group content is unavailable.");
  }
  return {
    ...result,
    candidates: result.candidates,
    inputHash: result.inputHash,
  };
};

/**
 * Reserve every candidate under the same owner lock used by family deletion.
 * @param {string} ownerId - Owner whose family lock fences the comparison reservation.
 * @param {z.infer<typeof eveResponseGroupInput>} value - Comparison input whose complete content hash and ordered candidates define replay identity.
 * @returns {Promise<ReservedResponseGroup>} The allocated or replayed group with available candidate content, after committing its reservation.
 */
const reserveEveResponseGroup = async (
  ownerId: string,
  value: GroupInput
): Promise<ReservedResponseGroup> => {
  const result = await withConversationWrite(
    ownerId,
    async (tx) => await reserveGroupRow(tx, ownerId, value)
  );
  return requireGroup(result);
};

/**
 * Caller holds the owner family lock; retain identities but erase request metadata.
 * @param {ResponseGroupTransaction} tx - Native deletion transaction already holding the owner family lock.
 * @param {string} ownerId - Owner whose source and candidate groups are tombstoned.
 * @param {{ id: string; operationId: string; }[]} family - Conversation and operation identities defining the deleted family.
 */
const tombstoneEveResponseGroups = async (
  tx: ResponseGroupTombstoneTransaction,
  ownerId: string,
  family: readonly Readonly<{
    id: string;
    operationId: string;
  }>[]
): Promise<void> => {
  const operations = sql`ARRAY[${sql.join(
    family.map((row) => sql`${row.operationId}::uuid`),
    sql`, `
  )}]`;
  await tx
    .update(eveResponseGroup)
    .set({ candidates: null, deleted: true, inputHash: null })
    .where(
      and(
        eq(eveResponseGroup.ownerId, ownerId),
        or(
          inArray(
            eveResponseGroup.sourceBranchId,
            family.map((row) => row.id)
          ),
          sql`${eveResponseGroup.candidateOperationIds} && ${operations}`
        )
      )
    );
};

/**
 * Clear an old rejection before retry; only a definitive result may replace it.
 * @param {string} ownerId - Owner whose family lock serializes the candidate update.
 * @param {string} groupId - Live response group containing the candidate operation.
 * @param {string} operationId - Exact candidate operation whose rejection is replaced or cleared.
 * @param {{ error: string; code?: string; } | undefined} rejection - Definitive rejection details; absence clears the prior rejection for retry.
 */
const recordEveResponseGroupRejection = async (
  ownerId: string,
  groupId: string,
  operationId: string,
  rejection?: {
    readonly error: string;
    readonly code?: string;
  }
): Promise<void> => {
  await withConversationWrite(ownerId, async (tx) => {
    const condition = and(
      eq(eveResponseGroup.ownerId, ownerId),
      eq(eveResponseGroup.id, groupId),
      eq(eveResponseGroup.deleted, false),
      sql`not ${hasRetiredGroupMember(ownerId)}`
    );
    const [group] = await tx.select().from(eveResponseGroup).where(condition);
    if (
      group?.candidates?.some(
        (candidate: { readonly operationId: string }) =>
          candidate.operationId === operationId
      ) !== true
    ) {
      throw new Error("Response group is unavailable.");
    }
    const candidates = group.candidates.map(
      (
        candidate: ReadonlyNativeSurface<
          NonNullable<ResponseGroupRow["candidates"]>[number]
        >
      ) => {
        if (candidate.operationId === operationId) {
          return {
            modelId: candidate.modelId,
            operationId,
            ...(rejection ? { rejection } : {}),
          };
        }
        return candidate;
      }
    );
    await tx.update(eveResponseGroup).set({ candidates }).where(condition);
  });
};

export {
  hasRetiredGroupMember,
  recordEveResponseGroupRejection,
  reserveEveResponseGroup,
  tombstoneEveResponseGroups,
};
