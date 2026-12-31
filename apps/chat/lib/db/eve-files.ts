import { lockEveFamilies } from "./eve-family-lock";
import { and, eq, inArray, isNull, or, notExists } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { isFileStorageKey } from "@/lib/file-url";

import type { Database } from "./client";
import { getDb } from "./client";
import { eveConversation, eveFileReference, eveStoredFile } from "./schema";

// The locked query already read the registered storage identity. Opening
// another pooled connection here can deadlock even with just one upload.
type StorageLookup = (fileId: string) => string;
const lockedFile =
  (file: {
    readonly key: string;
    readonly storageKey: string;
  }): StorageLookup =>
  (id) => {
    if (id !== file.key) {
      throw new Error("File outside the locked scope.");
    }
    return file.storageKey;
  };

const FIRST_ROW_INDEX = 0;
const MAXIMUM_ATTACHMENT_REFERENCES = 16;

// Native capabilities used by locked storage writes and reservations.
type FileTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type FileLockTransaction = Readonly<
  Pick<FileTransaction, "execute" | "select">
>;
type FileWriteTransaction = Readonly<
  Pick<FileTransaction, "execute" | "insert" | "select">
>;

/**
 * Reserve a fresh upload before storage I/O; never overwrite an existing key.
 * @param {string} ownerId - Owner to bind to the new upload.
 * @param {string} key - Fresh validated storage key to reserve.
 */
const reserveEveUpload = async (
  ownerId: string,
  key: string
): Promise<void> => {
  if (!(ownerId && isFileStorageKey(key))) {
    throw new Error("Invalid upload ownership reservation.");
  }
  await getDb().insert(eveStoredFile).values({ key, ownerId });
};

/**
 * Serialize admitted storage writes with orphan cleanup and reference creation.
 * @param {string} ownerId - Owner whose family lock protects the write.
 * @param {string} key - Active upload reservation to recheck under the lock.
 * @param {(lookup: StorageLookup) => Promise<Result>} write - Storage operation admitted after ownership validation.
 * @returns {Promise<Result>} The storage operation result after the transaction completes.
 */
const writeEveUpload = async <Result>(
  ownerId: string,
  key: string,
  write: (lookup: StorageLookup) => Promise<Result>
): Promise<Result> =>
  await getDb().transaction(async (tx: FileLockTransaction) => {
    await lockEveFamilies(tx, [ownerId]);
    const fileRows = await tx
      .select({ key: eveStoredFile.key, storageKey: eveStoredFile.storageKey })
      .from(eveStoredFile)
      .where(
        and(
          eq(eveStoredFile.key, key),
          eq(eveStoredFile.ownerId, ownerId),
          eq(eveStoredFile.state, "active")
        )
      );
    const file = fileRows.at(FIRST_ROW_INDEX);
    if (!file) {
      throw new Error("Upload reservation is unavailable.");
    }
    return await write(lockedFile(file));
  });

/**
 * Register server-created keys only; a caller-supplied URL is not ownership proof.
 * @param {string} ownerId - Owner that must match any existing active file row.
 * @param {string} key - Server-created storage key to register.
 */
const registerEveStoredFile = async (
  ownerId: string,
  key: string
): Promise<void> => {
  if (!(ownerId && isFileStorageKey(key))) {
    throw new Error("Invalid file ownership registration.");
  }
  await getDb()
    .insert(eveStoredFile)
    .values({ key, ownerId })
    .onConflictDoNothing();
  const savedRows = await getDb()
    .select({ ownerId: eveStoredFile.ownerId, state: eveStoredFile.state })
    .from(eveStoredFile)
    .where(eq(eveStoredFile.key, key));
  const saved = savedRows.at(FIRST_ROW_INDEX);
  if (!saved || saved.ownerId !== ownerId || saved.state !== "active") {
    throw new Error("File ownership cannot be reassigned.");
  }
};
/**
 * Claim before dispatch; failed/uncertain sends retain their references safely.
 * @param {string} ownerId - Owner of the conversation and every attachment.
 * @param {string} branchId - Conversation that receives durable attachment references.
 * @param {readonly string[]} keys - Storage keys to validate and retain before dispatch.
 */
const referenceEveFiles = async (
  ownerId: string,
  branchId: string,
  keys: readonly string[]
): Promise<void> => {
  const uniqueKeys = [...new Set(keys)].toSorted();
  if (uniqueKeys.length === 0) {
    return;
  }
  if (
    uniqueKeys.length > MAXIMUM_ATTACHMENT_REFERENCES ||
    uniqueKeys.some((key) => !isFileStorageKey(key))
  ) {
    throw new Error("Invalid attachment references.");
  }
  await getDb().transaction(async (tx: FileWriteTransaction) => {
    // Serializes with deletion and fork reservation, before observing state.
    await lockEveFamilies(tx, [ownerId]);
    const conversationRows = await tx
      .select()
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.id, branchId),
          eq(eveConversation.ownerId, ownerId)
        )
      );
    const conversation = conversationRows.at(FIRST_ROW_INDEX);
    if (!(
      conversation &&
      ["creating", "uncertain", "bound"].includes(conversation.state)
    )) {
      throw new Error("Conversation is unavailable for attachments.");
    }
    const files = await tx
      .select({ key: eveStoredFile.key })
      .from(eveStoredFile)
      .where(
        and(
          eq(eveStoredFile.ownerId, ownerId),
          eq(eveStoredFile.state, "active"),
          inArray(eveStoredFile.key, uniqueKeys)
        )
      )
      .for("share");
    if (files.length !== uniqueKeys.length) {
      throw new Error("Attachment is not owned by this user.");
    }
    await tx
      .insert(eveFileReference)
      .values(uniqueKeys.map((key) => ({ branchId, key, ownerId })))
      .onConflictDoNothing();
  });
};

/**
 * Preflight rejects invalid initial input before a creation reservation exists.
 * @param {string} ownerId - Owner required for every active attachment.
 * @param {readonly string[]} keys - Initial attachment storage keys to validate.
 */
const assertEveFilesOwned = async (
  ownerId: string,
  keys: readonly string[]
): Promise<void> => {
  const uniqueKeys = [...new Set(keys)];
  if (uniqueKeys.length === 0) {
    return;
  }
  if (
    uniqueKeys.length > MAXIMUM_ATTACHMENT_REFERENCES ||
    uniqueKeys.some((key) => !isFileStorageKey(key))
  ) {
    throw new Error("Invalid attachment references.");
  }
  const files = await getDb()
    .select({ key: eveStoredFile.key })
    .from(eveStoredFile)
    .where(
      and(
        eq(eveStoredFile.ownerId, ownerId),
        eq(eveStoredFile.state, "active"),
        inArray(eveStoredFile.key, uniqueKeys)
      )
    );
  if (files.length !== uniqueKeys.length) {
    throw new Error("Attachment is not owned by this user.");
  }
};

/**
 * Persist the key before storage I/O so a failed upload remains discoverable.
 * @param {string} ownerId - Owner of the bound conversation and generated file.
 * @param {string} branchId - Bound conversation that retains the generated file.
 * @param {string} key - File key reserved before the upload.
 * @param {{ reuse: boolean } | undefined} options - Permit retries for the same active file reference.
 */
const reserveEveGeneratedFile = async (
  ownerId: string,
  branchId: string,
  key: string,
  options?: Readonly<{ reuse: boolean }>
): Promise<void> => {
  if (!isFileStorageKey(key)) {
    throw new Error("Invalid storage key.");
  }
  await getDb().transaction(async (tx: FileWriteTransaction) => {
    await lockEveFamilies(tx, [ownerId]);
    const conversationRows = await tx
      .select({ id: eveConversation.id })
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.id, branchId),
          eq(eveConversation.ownerId, ownerId),
          eq(eveConversation.state, "bound")
        )
      );
    const conversation = conversationRows.at(FIRST_ROW_INDEX);
    if (!conversation) {
      throw new Error("Conversation is unavailable for generated files.");
    }
    if (options?.reuse === true) {
      const existing = await tx
        .select({ key: eveStoredFile.key })
        .from(eveStoredFile)
        .innerJoin(
          eveFileReference,
          eq(eveFileReference.key, eveStoredFile.key)
        )
        .where(
          and(
            eq(eveStoredFile.key, key),
            eq(eveStoredFile.ownerId, ownerId),
            eq(eveStoredFile.state, "active"),
            eq(eveFileReference.branchId, branchId),
            eq(eveFileReference.ownerId, ownerId)
          )
        );
      if (existing.length > 0) {
        return;
      }
    }
    await tx.insert(eveStoredFile).values({ key, ownerId });
    await tx.insert(eveFileReference).values({ branchId, key, ownerId });
  });
};

type FileScope =
  | string
  | {
      readonly sessionId: string;
      readonly reservationId?: string;
      readonly allowPending: boolean;
    };

const conversationFileScope = (tx: FileLockTransaction, scope: FileScope) => {
  const bound = eq(eveConversation.state, "bound");
  if (typeof scope === "string") {
    return and(eq(eveConversation.id, scope), bound);
  }
  const session = and(bound, eq(eveConversation.sessionId, scope.sessionId));
  if (scope.reservationId === undefined) {
    return session;
  }
  // EVE can stage the first attachment before turn.started binds the session.
  // Only the verified creation command's own pre-claimed references qualify.
  if (!scope.allowPending) {
    return and(session, eq(eveConversation.id, scope.reservationId));
  }
  const existing = alias(eveConversation, "existing");
  return and(
    eq(eveConversation.id, scope.reservationId),
    or(
      session,
      and(
        inArray(eveConversation.state, ["creating", "uncertain"]),
        isNull(eveConversation.sessionId),
        notExists(
          tx
            .select({ id: existing.id })
            .from(existing)
            .where(eq(existing.sessionId, scope.sessionId))
        )
      )
    )
  );
};

/**
 * Serialize file access with conversation deletion after validating the active conversation reference.
 * @param {string} ownerId - Owner whose family lock protects file access.
 * @param {FileScope} scope - Bound conversation or authenticated channel session.
 * @param {string} key - Active conversation file reference to validate.
 * @param {(lookup: StorageLookup) => Promise<Result>} access - Storage operation admitted while the deletion fence is locked.
 * @returns {Promise<Result>} The storage operation result after the transaction completes.
 */
const withEveConversationFile = async <Result>(
  ownerId: string,
  scope: FileScope,
  key: string,
  access: (lookup: StorageLookup) => Promise<Result>
): Promise<Result> =>
  await getDb().transaction(async (tx: FileLockTransaction) => {
    await lockEveFamilies(tx, [ownerId]);
    const referenceRows = await tx
      .select({
        key: eveFileReference.key,
        storageKey: eveStoredFile.storageKey,
      })
      .from(eveFileReference)
      .innerJoin(eveStoredFile, eq(eveStoredFile.key, eveFileReference.key))
      .innerJoin(
        eveConversation,
        eq(eveConversation.id, eveFileReference.branchId)
      )
      .where(
        and(
          eq(eveFileReference.key, key),
          eq(eveStoredFile.state, "active"),
          conversationFileScope(tx, scope),
          eq(eveFileReference.ownerId, ownerId),
          eq(eveStoredFile.ownerId, ownerId),
          eq(eveConversation.ownerId, ownerId)
        )
      );
    const reference = referenceRows.at(FIRST_ROW_INDEX);
    if (!reference) {
      throw new Error("File is unavailable in this conversation.");
    }
    return await access(lockedFile(reference));
  });

export {
  assertEveFilesOwned,
  referenceEveFiles,
  registerEveStoredFile,
  reserveEveGeneratedFile,
  reserveEveUpload,
  withEveConversationFile,
  writeEveUpload,
};
