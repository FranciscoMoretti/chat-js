import { z } from "zod";

// Sending and restoring messages use these limits even without the upload UI.
export const attachmentPolicy = {
  allowWorkspaceFiles: true,
  maxBytes: 1024 * 1024,
  inlineTypes: ["image/jpeg", "image/png", "application/pdf"] as const,
};

export const isInlineAttachment = (type: string): boolean =>
  attachmentPolicy.inlineTypes.some((mime) => mime === type);

// Never serve arbitrary browser-provided types from the app origin.
export const attachmentType = z.enum([
  ...attachmentPolicy.inlineTypes,
  "text/markdown",
  "application/octet-stream",
]);

export const isWorkspaceFile = (type: string): boolean =>
  type === "application/octet-stream" || type === "text/markdown";

export const supportsAttachment = (
  type: z.infer<typeof attachmentType>,
  input?: { readonly pdf?: boolean; readonly image?: boolean }
): boolean => {
  if (isWorkspaceFile(type)) {
    return true;
  }
  return type === "application/pdf"
    ? input?.pdf === true
    : input?.image === true;
};
