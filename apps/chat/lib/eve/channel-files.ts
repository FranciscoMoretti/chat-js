import type { EveChannelConfig } from "eve/channels/eve";
import { z } from "zod";
import type { ToolContext } from "eve/tools";
import {
  keyFromFileUrl,
  createFileUrl,
  isFileStorageKey,
} from "@/lib/file-url";
import { callChatApp } from "./call-chat-app";
import { accountOwner, currentAccountOwner } from "./session-identity";

type FileContext = NonNullable<
  Parameters<NonNullable<EveChannelConfig["fetchFile"]>>[1]
>;

const attachment = z.strictObject({
  ownerId: z.string(),
  sessionId: z.string(),
  key: z.string(),
  content: z.base64(),
  mediaType: z.string().min(1),
});

/** Only an unrecognized URL may fall through to EVE's public fetcher. */
export const fetchEveChannelFile = async (
  url: string,
  context?: Pick<FileContext, "session">
): Promise<{ bytes: Buffer; mediaType: string } | null> => {
  const key = keyFromFileUrl(url);
  if (key === null) {
    return null;
  }
  const session = context?.session;
  const ownerId = session?.auth.current && accountOwner(session);
  if (!session || typeof ownerId !== "string") {
    throw new Error("Attachment resolution requires an authenticated owner.");
  }
  const result = attachment.parse(
    await callChatApp("files", {
      kind: "attachment",
      key,
      ownerId,
      sessionId: session.id,
      reservationId: session.auth.initiator?.attributes.chatjsReservationId,
    })
  );
  if (
    result.ownerId !== ownerId ||
    result.sessionId !== session.id ||
    result.key !== key
  ) {
    throw new Error("Attachment scope mismatch.");
  }
  return {
    bytes: Buffer.from(result.content, "base64"),
    mediaType: result.mediaType,
  };
};

export const maxToolFileBytes = 32 * 1024 * 1024;

const uploadReceipt = z.strictObject({
  ownerId: z.string(),
  sessionId: z.string(),
  callId: z.string(),
  fileId: z.string().refine(isFileStorageKey),
  pathname: z.string(),
  contentType: z.string(),
});

/** Reauthorize the live session for each tool read or write. Never expose the callback credential. */
export const requestToolFile = async (
  context: Readonly<
    Pick<ToolContext, "abortSignal" | "session" | "toolName" | "callId">
  >,
  request:
    | { readonly kind: "read"; readonly key: string }
    | {
        readonly kind: "upload";
        readonly content: string;
        readonly filename: string;
        readonly contentType?: string;
        readonly publication: string;
      }
) => {
  const { session, abortSignal, callId, toolName } = context;
  const ownerId = currentAccountOwner(session);
  if (ownerId === null) {
    throw new Error("File access requires the conversation owner's authority.");
  }
  const result = await callChatApp(
    "files",
    {
      ...request,
      ownerId,
      sessionId: session.id,
      callId,
      toolName,
      reservationId: session.auth.initiator?.attributes.chatjsReservationId,
    },
    abortSignal
  );
  abortSignal.throwIfAborted();
  if (request.kind === "read") {
    const file = attachment.parse(result);
    if (
      file.ownerId !== ownerId ||
      file.sessionId !== session.id ||
      file.key !== request.key
    ) {
      throw new Error("Attachment scope mismatch.");
    }
    const bytes = Buffer.from(file.content, "base64");
    if (bytes.byteLength > maxToolFileBytes) {
      throw new Error("File exceeds the tool limit.");
    }
    return new Blob([bytes], { type: file.mediaType });
  }
  const receipt = uploadReceipt.parse(result);
  if (
    receipt.ownerId !== ownerId ||
    receipt.sessionId !== session.id ||
    receipt.callId !== callId
  ) {
    throw new Error("Upload scope mismatch.");
  }
  const { fileId, pathname, contentType } = receipt;
  return { fileId, pathname, contentType, url: createFileUrl(fileId) };
};
