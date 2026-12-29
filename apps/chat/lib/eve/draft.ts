import { attachmentType } from "./attachment-type";
import { z } from "zod";

import { eveMessageInput } from "./message-input";
import type { EveMessageInput } from "./message-input";
import type { ReadonlyEveMessageInput } from "./readonly-message-types";

const HEX_RADIX = 16;
const HEX_BYTE_WIDTH = 2;

const draftAttachment = z.object({
  contentType: attachmentType,
  digest: z.string(),
  name: z.string(),
  url: z.string(),
});

type DraftAttachment = z.infer<typeof draftAttachment>;

const restoreDraft = (
  message: ReadonlyEveMessageInput
): {
  text: string;
  attachments: DraftAttachment[];
} => {
  if (typeof message === "string") {
    return { attachments: [], text: message };
  }
  return {
    attachments: message
      .filter((part) => part.type === "file")
      .map((part) => ({
        contentType: part.mediaType,
        digest: "",
        name: part.filename,
        url: part.data,
      })),
    text: message
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n"),
  };
};

const draftMessage = (
  text: string,
  attachments: readonly Readonly<DraftAttachment>[]
): EveMessageInput => {
  if (attachments.length === 0) {
    return eveMessageInput.parse(text);
  }
  return eveMessageInput.parse([
    ...(text.trim() ? [{ text, type: "text" }] : []),
    ...attachments.map((file) => ({
      data: file.url,
      filename: file.name,
      mediaType: file.contentType,
      type: "file",
    })),
  ]);
};

const attachmentDigest = async (
  bytes: Readonly<ArrayBuffer>
): Promise<string> =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (byte) => byte.toString(HEX_RADIX).padStart(HEX_BYTE_WIDTH, "0")
  ).join("");
export { attachmentDigest, draftAttachment, draftMessage, restoreDraft };
export type { DraftAttachment };
