import { z } from "zod";

// Non-native files are staged by EVE in the sandbox. Never serve arbitrary
// browser-provided types (for example HTML or SVG) from the app origin.
export const attachmentType = z.enum([
  "image/jpeg",
  "image/png",
  "application/pdf",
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
