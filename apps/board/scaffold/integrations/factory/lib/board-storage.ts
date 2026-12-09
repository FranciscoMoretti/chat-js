import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { BlobStore } from "@vercel/board/backend-postgres";
import { vercelBlob } from "@vercel/board/backend-postgres/blob-vercel";
import { Files, FilesError } from "files-sdk";

import { createStorageAdapter } from "../../../chatjs/providers/storage.ts";
import { storageId, storageOptions } from "../../../chatjs/providers/storage-options.ts";

import { selfHostedBoard } from "./local-board.ts";

const provider: string = storageId;
const privateDisk = selfHostedBoard && provider === "memory";
const filesDir = resolve(process.env.FACTORY_FILES_DIR || ".board/files");
const filePath = (key: string) => join(filesDir, createHash("sha256").update(key).digest("hex"));

const diskStorage: BlobStore = {
  async put(key, data, contentType) {
    await mkdir(filesDir, { mode: 0o700, recursive: true });
    const path = filePath(key);
    const temporary = path + "." + randomUUID();
    try {
      const header = Buffer.from(JSON.stringify(contentType) + "\n");
      await writeFile(temporary, Buffer.concat([header, data]), { mode: 0o600, flag: "wx" });
      await rename(temporary, path);
    } finally {
      await rm(temporary, { force: true });
    }
  },
  async get(key) {
    let stored: Buffer;
    try {
      stored = await readFile(filePath(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    const split = stored.indexOf(10);
    if (split < 0) throw new Error("Board attachment metadata is missing.");
    const contentType: unknown = JSON.parse(stored.subarray(0, split).toString());
    if (typeof contentType !== "string") throw new Error("Board attachment metadata is invalid.");
    return { data: stored.subarray(split + 1), contentType };
  },
};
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
export const boardStorage: BlobStore = privateDisk ? diskStorage : {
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
