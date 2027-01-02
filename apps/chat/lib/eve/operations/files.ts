import { z } from "zod";
import { installedToolNames } from "@/chatjs/generated/installed-tools";
import { attachmentPolicy } from "@/lib/eve/attachment-type";
import { withEveConversationFile } from "@/lib/db/eve-files";
import {
  downloadFile,
  getFileMetadata,
  isFileStorageConfigured,
} from "@/lib/file-storage";
import { isFileStorageKey } from "@/lib/file-url";
import { confirmChatBinding } from "./binding";
import { generatedFileUploader } from "../published-files";
import { maxToolFileBytes } from "../channel-files";

const identity = {
  ownerId: z.string().regex(/^\S+$/u),
  sessionId: z.string().regex(/^[A-Za-z0-9_-]+$/u),
  reservationId: z.uuid().optional(),
};
const tool = {
  ...identity,
  toolName: z.string().refine((name) => installedToolNames.has(name)),
  callId: z.string().min(1).max(1024),
};
const key = z.string().refine(isFileStorageKey);
const request = z.discriminatedUnion("kind", [
  z.strictObject({ ...identity, kind: z.literal("attachment"), key }),
  z.strictObject({ ...tool, kind: z.literal("read"), key }),
  z.strictObject({
    ...tool,
    kind: z.literal("upload"),
    filename: z.string().min(1).max(4096),
    contentType: z
      .string()
      .max(256)
      .regex(/^[ -~]+$/u)
      .optional(),
    publication: z.string().min(1).max(2048),
    content: z
      .string()
      .max(Math.ceil(maxToolFileBytes / 3) * 4)
      .pipe(z.base64()),
  }),
]);

/** Only the trusted channel or an installed tool can request bytes. Provider keys never leave Chat. */
export const chatFiles = async (
  input: unknown,
  signal: AbortSignal = AbortSignal.timeout(15_000)
) => {
  signal.throwIfAborted();
  const fileRequest = request.parse(input);
  const { ownerId, sessionId, reservationId } = fileRequest;
  if (fileRequest.kind === "upload") {
    const { callId, toolName, publication, filename, contentType, content } =
      fileRequest;
    const scope = await confirmChatBinding(
      { ownerId, sessionId, reservationId },
      signal
    );
    if ("code" in scope || !isFileStorageConfigured()) {
      throw new Error("Tool upload unavailable.");
    }
    const bytes = Buffer.from(content, "base64");
    if (bytes.byteLength > maxToolFileBytes) {
      throw new Error("File exceeds the tool limit.");
    }
    const upload = generatedFileUploader(scope, signal, {
      idempotencyKey: JSON.stringify([
        "tool",
        sessionId,
        toolName,
        callId,
        publication,
      ]),
    });
    const stored = await upload(filename, bytes, contentType);
    signal.throwIfAborted();
    return {
      ownerId,
      sessionId,
      callId,
      fileId: stored.fileId,
      pathname: stored.pathname,
      contentType: stored.contentType,
    };
  }
  const fileId = fileRequest.key;
  const limit =
    fileRequest.kind === "attachment"
      ? attachmentPolicy.maxBytes
      : maxToolFileBytes;
  return await withEveConversationFile(
    ownerId,
    {
      sessionId,
      reservationId,
      allowPending: fileRequest.kind === "attachment",
    },
    fileId,
    async (lookup) => {
      signal.throwIfAborted();
      const metadata = await getFileMetadata(fileId, lookup);
      if (metadata.size > limit) {
        throw new Error("File exceeds the size limit.");
      }
      signal.throwIfAborted();
      const file = await downloadFile(fileId, undefined, lookup);
      const bytes = Buffer.from(await file.arrayBuffer());
      signal.throwIfAborted();
      if (bytes.byteLength > limit) {
        throw new Error("File exceeds the size limit.");
      }
      return {
        ownerId,
        sessionId,
        key: fileId,
        mediaType: file.type,
        content: bytes.toString("base64"),
      };
    }
  );
};
