import {
  reserveEveGeneratedFile,
  withEveConversationFile,
} from "@/lib/db/eve-files";
import { createHash } from "node:crypto";
import { uploadFileAtKey, getFileMetadata } from "@/lib/file-storage";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

export const generatedKey = (branchId: string, idempotencyKey: string) =>
  createHash("sha256")
    .update(JSON.stringify([branchId, idempotencyKey]))
    .digest("base64url")
    .slice(0, 24);

type FileUploader = (
  filename: string,
  body: Parameters<typeof uploadFileAtKey>[2],
  contentType?: string
) => ReturnType<typeof uploadFileAtKey>;

/** Resolve only a live reference in this owner's branch. A reserved key
 * without a completed storage write is not a downloadable file. */
export const generatedFileMetadata = async (
  ownerId: string,
  branchId: string,
  idempotencyKey: string
) => {
  const fileId = generatedKey(branchId, idempotencyKey);
  return await withEveConversationFile(
    ownerId,
    branchId,
    fileId,
    async (lookup) => {
      const file = await getFileMetadata(fileId, lookup);
      return { fileId, size: file.size };
    }
  );
};

/** A verified branch still needs fresh ownership checks at reservation and upload. */
export const generatedFileUploader =
  (
    scope: Readonly<{ ownerId: string; branchId: string }>,
    signal: ReadonlyNativeSurface<AbortSignal>,
    options: Readonly<{ idempotencyKey: string }>
  ): FileUploader =>
  async (filename, body, contentType) => {
    signal.throwIfAborted();
    const key = generatedKey(scope.branchId, options.idempotencyKey);
    await reserveEveGeneratedFile(scope.ownerId, scope.branchId, key, {
      reuse: true,
    });
    return await withEveConversationFile(
      scope.ownerId,
      scope.branchId,
      key,
      async (lookup) => {
        signal.throwIfAborted();
        return await uploadFileAtKey(key, filename, body, contentType, {
          reuse: true,
          lookup,
        });
      }
    );
  };
