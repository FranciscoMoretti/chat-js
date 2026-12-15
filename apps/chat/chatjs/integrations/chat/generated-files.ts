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
import type { FileUploader } from "@/lib/file-storage";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { ToolContext, WorkflowStepToolContext } from "eve/tools";
import { resolveEveConversationScope } from "@/lib/eve/conversation-scope";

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
      ? createHash("sha256")
          .update(JSON.stringify([scope.branchId, options.idempotencyKey]))
          .digest("base64url")
          .slice(0, 24)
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
      async () => {
        context.abortSignal.throwIfAborted();
        return await uploadFileAtKey(key, filename, body, contentType);
      }
    );
  };

/** Resolve the session owner and keep the deletion fence for the entire read. */
export const withConversationFile = async <Result>(
  context: Readonly<WorkflowStepToolContext>,
  fileId: string,
  consume: (file: {
    readonly stat: () => ReturnType<typeof getFileMetadata>;
    readonly read: () => ReturnType<typeof downloadFile>;
  }) => Promise<Result>
): Promise<Result> => {
  const { current, initiator } = context.session.auth;
  if (
    context.session.parent ||
    current?.authenticator !== "chatjs-gateway" ||
    current.principalId !== initiator?.principalId
  ) {
    throw new Error(
      "File import requires the current ChatJS conversation owner's authority."
    );
  }
  const { ownerId, branchId } = await resolveEveConversationScope(
    current.principalId,
    context.session.id,
    context.abortSignal
  );
  return await withEveConversationFile(
    ownerId,
    branchId,
    fileId,
    async () =>
      await consume({
        stat: async () => await getFileMetadata(fileId),
        read: async () => await downloadFile(fileId),
      })
  );
};
