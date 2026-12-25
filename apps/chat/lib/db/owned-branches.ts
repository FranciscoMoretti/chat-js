import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "./client";
import { getDb } from "./client";
import { lockEveFamilies } from "./eve-family-lock";
import { eveConversation, eveFileReference } from "./schema";

const ownedAndBound = (ownerId: string) =>
  and(eq(eveConversation.ownerId, ownerId), eq(eveConversation.state, "bound"));

/** Keep reservation and replay atomic with deletion, even before a branch exists. */
export const withConversationWrite = async <Result>(
  ownerId: string,
  write: (
    tx: Readonly<Pick<Database, "select" | "insert" | "update" | "delete">>
  ) => Promise<Result>
): Promise<Result> =>
  await getDb().transaction(async (tx) => {
    await lockEveFamilies(tx, [ownerId]);
    return await write(tx);
  });

/** Identities retained across plugin removal. Never use these rows to authorize reads. */
export const retiredBranches = (ownerId: string) =>
  getDb()
    .select({
      branchId: eveConversation.id,
      operationId: eveConversation.operationId,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        inArray(eveConversation.state, ["deleting", "deleted"])
      )
    )
    .as("retired_branches");

const identity = {
  branchId: eveConversation.id,
  chatId: eveConversation.chatId,
  sessionId: eveConversation.sessionId,
};

/** Join this projection in the same statement that reads or updates feature data. */
export const ownedBranches = (ownerId: string) =>
  getDb()
    .select({ ...identity, createdAt: eveConversation.createdAt })
    .from(eveConversation)
    .where(ownedAndBound(ownerId))
    .as("owned_branches");

/**
 * Resolve the exact branch inside the write transaction. Family operations
 * coordinate with cleanup. Row locks protect one branch until commit.
 * Missing or unbound branches skip the callback. Throw to roll back a write.
 */
export const withOwnedBranch = async <Result>(
  target: Readonly<
    { ownerId: string } & (
      | {
          branchId: string;
          sessionId?: never;
          lock: "family" | "share" | "update";
        }
      | { sessionId: string; branchId?: never; lock: "update" }
    )
  >,
  mutate: (context: {
    readonly tx: Readonly<
      Pick<Database, "select" | "insert" | "update" | "delete">
    >;
    /** Intersect candidate keys with this branch's references in the same transaction. */
    readonly referencedFileKeys: (
      keys: readonly string[]
    ) => Promise<ReadonlySet<string>>;
    readonly branchId: string;
    readonly chatId: string;
    readonly sessionId: string | null;
  }) => Promise<Result>
): Promise<Result | null> =>
  await getDb().transaction(async (tx) => {
    if (target.lock === "family") {
      await lockEveFamilies(tx, [target.ownerId]);
    }
    const query = tx
      .select(identity)
      .from(eveConversation)
      .where(
        and(
          ownedAndBound(target.ownerId),
          target.branchId === undefined
            ? eq(eveConversation.sessionId, target.sessionId)
            : eq(eveConversation.id, target.branchId)
        )
      );
    const rows = await (target.lock === "family"
      ? query
      : query.for(target.lock));
    const branch = rows.at(0);
    if (!branch) {
      return null;
    }
    return await mutate({
      tx,
      ...branch,
      referencedFileKeys: async (keys) => {
        if (keys.length === 0) {
          return new Set<string>();
        }
        const files = await tx
          .select({ key: eveFileReference.key })
          .from(eveFileReference)
          .where(
            and(
              eq(eveFileReference.ownerId, target.ownerId),
              eq(eveFileReference.branchId, branch.branchId),
              inArray(eveFileReference.key, keys)
            )
          );
        return new Set(files.map(({ key }) => key));
      },
    });
  });

export const getOwnedBranchSession = async (
  ownerId: string,
  branchId: string
) => {
  const [branch] = await getDb()
    .select({ sessionId: eveConversation.sessionId })
    .from(eveConversation)
    .where(and(ownedAndBound(ownerId), eq(eveConversation.id, branchId)));
  return branch?.sessionId ?? null;
};
