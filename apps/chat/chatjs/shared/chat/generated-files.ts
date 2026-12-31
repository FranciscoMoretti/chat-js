import { requestToolFile, maxToolFileBytes } from "@/lib/eve/channel-files";
import { currentAccountOwner } from "@/lib/eve/session-identity";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { ToolContext } from "eve/tools";
import type { Body } from "files-sdk";
import { resolveEveConversationScope } from "@/lib/eve/conversation-scope";

type FileContext = Readonly<
  Pick<ToolContext, "abortSignal" | "session" | "callId" | "toolName">
>;

export type FileUploader = (
  filename: string,
  body: ReadonlyNativeSurface<Body>,
  contentType?: string
) => Promise<{
  contentType: string;
  fileId: string;
  pathname: string;
  url: string;
}>;

const checkSize = (size: number) => {
  if (size > maxToolFileBytes) {
    throw new Error("Files must be 32 MiB or smaller.");
  }
};

const encodeFile = async (
  body: ReadonlyNativeSurface<Body>,
  signal: AbortSignal
) => {
  signal.throwIfAborted();
  if (typeof body === "string") {
    checkSize(Buffer.byteLength(body));
    return Buffer.from(body).toString("base64");
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    checkSize(body.byteLength);
    const bytes =
      body instanceof ArrayBuffer
        ? Buffer.from(body)
        : Buffer.from(body.buffer, body.byteOffset, body.byteLength);
    return bytes.toString("base64");
  }
  if (body instanceof Blob) {
    checkSize(body.size);
    return Buffer.from(await body.arrayBuffer()).toString("base64");
  }
  if (!("getReader" in body)) {
    throw new TypeError("Unsupported file body.");
  }
  const reader: ReadableStreamDefaultReader<Uint8Array> = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      // oxlint-disable-next-line eslint/no-await-in-loop -- Enforce the byte limit before accepting each ordered chunk.
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      checkSize(size);
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size).toString("base64");
};

export const eveGeneratedFileUploader = (
  context: FileContext,
  options?: Readonly<{ idempotencyKey: string }>
): FileUploader => {
  // Media tools acquire their publisher before starting a paid generation.
  // The upload operation checks live ownership again before saving.
  if (currentAccountOwner(context.session) === null) {
    throw new Error("File access requires the conversation owner's authority.");
  }
  let index = 0;
  return async (filename, body, contentType) => {
    const publication = options
      ? JSON.stringify(["key", options.idempotencyKey])
      : JSON.stringify(["index", index]);
    index += 1;
    const content = await encodeFile(body, context.abortSignal);
    const receipt = await requestToolFile(context, {
      kind: "upload",
      filename,
      contentType,
      content,
      publication,
    });
    if (receipt instanceof Blob) {
      throw new TypeError("Expected a file receipt.");
    }
    return receipt;
  };
};

/** Verify the current caller before acquiring the sandbox. */
export const authorizeConversationFileAccess = async (
  context: Readonly<Pick<ToolContext, "abortSignal" | "session">>
) => {
  const ownerId = currentAccountOwner(context.session);
  if (ownerId === null) {
    throw new Error("File access requires the conversation owner's authority.");
  }
  return await resolveEveConversationScope(
    ownerId,
    context.session.id,
    context.abortSignal
  );
};

/** Chat holds its deletion fence until all authorized bytes have been copied. */
export const withConversationFile = async <Result>(
  context: FileContext,
  fileId: string,
  consume: (file: {
    readonly stat: () => Promise<{ size: number }>;
    readonly read: () => Promise<Blob>;
  }) => Promise<Result>
): Promise<Result> => {
  const file = await requestToolFile(context, { kind: "read", key: fileId });
  if (!(file instanceof Blob)) {
    throw new TypeError("Expected a conversation file.");
  }
  return await consume({
    stat: async () => await Promise.resolve({ size: file.size }),
    read: async () => await Promise.resolve(file),
  });
};
