import {
  reserveEveGeneratedFile,
  withEveConversationFile,
} from "@/lib/db/eve-files";
import { createHash } from "node:crypto";
import {
  createFileId,
  uploadFileAtKey,
  getFileMetadata,
  downloadFile,
} from "@/lib/file-storage";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { ToolContext } from "eve/tools";
import { resolveEveConversationScope } from "@/lib/eve/conversation-scope";

export type FileUploader = (
  filename: string,
  body: Parameters<typeof uploadFileAtKey>[2],
  contentType?: string
) => ReturnType<typeof uploadFileAtKey>;

const generatedKey = (branchId: string, idempotencyKey: string) =>
  createHash("sha256")
    .update(JSON.stringify([branchId, idempotencyKey]))
    .digest("base64url")
    .slice(0, 24);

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

export const eveGeneratedFileUploader =
  (
    context: ReadonlyNativeSurface<
      Pick<ToolContext, "abortSignal"> & {
        readonly session?: {
          readonly id: string;
          readonly auth: {
            readonly initiator?: {
              readonly principalId: string;
            } | null;
          };
        };
      }
    >,
    options?: Readonly<{ idempotencyKey: string }>
  ): FileUploader =>
  async (filename, body, contentType) => {
    if (!context.session) {
      throw new Error("Generated files require a native session.");
    }
    const scope = await resolveEveConversationScope(
      context.session.auth.initiator?.principalId,
      context.session.id,
      context.abortSignal
    );
    const key = options
      ? generatedKey(scope.branchId, options.idempotencyKey)
      : createFileId();
    await (options
      ? reserveEveGeneratedFile(scope.ownerId, scope.branchId, key, {
          reuse: true,
        })
      : reserveEveGeneratedFile(scope.ownerId, scope.branchId, key));
    return await withEveConversationFile(
      scope.ownerId,
      scope.branchId,
      key,
      async (lookup) => {
        context.abortSignal.throwIfAborted();
        return await uploadFileAtKey(key, filename, body, contentType, {
          reuse: options !== undefined,
          lookup,
        });
      }
    );
  };

/** Verify the current caller before acquiring the sandbox or opening an existing file. */
export const authorizeConversationFileAccess = async (
  context: Readonly<Pick<ToolContext, "abortSignal" | "session">>
) => {
  const { current, initiator } = context.session.auth;
  if (
    context.session.parent ||
    current?.authenticator !== "chatjs-gateway" ||
    current.principalId !== initiator?.principalId
  ) {
    throw new Error(
      "File access requires the current ChatJS conversation owner's authority."
    );
  }
  return await resolveEveConversationScope(
    current.principalId,
    context.session.id,
    context.abortSignal
  );
};

/** Resolve the session owner and keep the deletion fence for the entire read. */
export const withConversationFile = async <Result>(
  context: Readonly<Pick<ToolContext, "abortSignal" | "session">>,
  fileId: string,
  consume: (file: {
    readonly stat: () => ReturnType<typeof getFileMetadata>;
    readonly read: () => ReturnType<typeof downloadFile>;
  }) => Promise<Result>
): Promise<Result> => {
  const { ownerId, branchId } = await authorizeConversationFileAccess(context);
  return await withEveConversationFile(
    ownerId,
    branchId,
    fileId,
    async (lookup) =>
      await consume({
        stat: async () => await getFileMetadata(fileId, lookup),
        read: async () => await downloadFile(fileId, undefined, lookup),
      })
  );
};
