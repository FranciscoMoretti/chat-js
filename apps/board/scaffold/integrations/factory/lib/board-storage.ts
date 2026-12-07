import type { BlobStore } from "@vercel/board/backend-postgres";
import { vercelBlob } from "@vercel/board/backend-postgres/blob-vercel";
import { Files, FilesError } from "files-sdk";

import { createStorageAdapter } from "../../../chatjs/providers/storage.ts";
import { storageId, storageOptions } from "../../../chatjs/providers/storage-options.ts";

const provider: string = storageId;
const vercel = provider === "vercel-blob" ? vercelBlob() : undefined;
const privateOptions = () => {
  // These providers default to public uploads. Board files use private delivery.
  switch (provider) {
    case "cloudinary":
      return { ...storageOptions, type: "authenticated" as const };
    case "uploadthing":
      return { ...storageOptions, acl: "private" as const };
    default:
      return storageOptions;
  }
};

const createFiles = () => new Files({ adapter: createStorageAdapter(privateOptions()), retries: 2 });
let files: Files | undefined;

const getFiles = () => {
  // Vercel Blob uses the active request's rotating OIDC token.
  if (vercel) return createFiles();
  return (files ??= createFiles());
};

// Board supplies its own board/ keys, separate from the ChatJS chat file namespace.
export const boardStorage: BlobStore = {
  async put(key, data, contentType) {
    await getFiles().upload(key, data, { contentType });
  },
  async get(key) {
    // Keep upload tickets and attachment metadata fresh after a CDN miss.
    if (vercel && key.endsWith(".json")) return vercel.get(key);
    try {
      const file = await getFiles().download(key, { as: "stream" });
      return { data: file.stream(), contentType: file.type };
    } catch (error) {
      if (error instanceof FilesError && error.code === "NotFound") return null;
      throw error;
    }
  },
  ...(vercel && { uploadUrl: vercel.uploadUrl, head: vercel.head }),
};
