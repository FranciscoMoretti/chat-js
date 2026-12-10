import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import pathModule from "node:path";
import type { BlobStore } from "@vercel/board/backend-postgres";
import { vercelBlob } from "@vercel/board/backend-postgres/blob-vercel";
import type { Files } from "files-sdk";
import { FilesError } from "files-sdk";

const diskStorage = (filesDir: string): BlobStore => {
  const filePath = (key: string) =>
    pathModule.join(filesDir, createHash("sha256").update(key).digest("hex"));

  return {
    async put(key, data, contentType) {
      await mkdir(filesDir, { mode: 0o700, recursive: true });
      const path = filePath(key);
      const temporary = `${path}.${randomUUID()}`;
      try {
        const header = Buffer.from(`${JSON.stringify(contentType)}\n`);
        await writeFile(temporary, Buffer.concat([header, data]), {
          mode: 0o600,
          flag: "wx",
        });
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
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          return null;
        }
        throw error;
      }
      const split = stored.indexOf(10);
      if (split === -1) {
        throw new Error("Board attachment metadata is missing.");
      }
      const contentType: unknown = JSON.parse(
        stored.subarray(0, split).toString()
      );
      if (typeof contentType !== "string") {
        throw new TypeError("Board attachment metadata is invalid.");
      }
      return { data: stored.subarray(split + 1), contentType };
    },
  };
};

export const createBoardStorage = <Options extends object>(options: {
  provider: string;
  diskDirectory?: string;
  storageOptions: Options;
  createFiles: (options: Options) => Files;
}): BlobStore => {
  if (options.diskDirectory !== undefined && options.provider === "memory") {
    return diskStorage(options.diskDirectory);
  }
  const vercel = options.provider === "vercel-blob" ? vercelBlob() : undefined;
  const privateOptions = () => {
    switch (options.provider) {
      case "cloudinary": {
        return { type: "authenticated" } as const;
      }
      case "uploadthing": {
        return { acl: "private" } as const;
      }
      default: {
        return {};
      }
    }
  };
  let cached: Files | undefined;
  // Vercel Blob obtains rotating OIDC credentials from each request.
  const files = () => {
    if (vercel) {
      return options.createFiles({
        ...options.storageOptions,
        ...privateOptions(),
      });
    }
    cached ??= options.createFiles({
      ...options.storageOptions,
      ...privateOptions(),
    });
    return cached;
  };
  return {
    async put(key, data, contentType) {
      await files().upload(key, data, { contentType });
    },
    async get(key) {
      // Keep upload tickets and attachment metadata fresh after a CDN miss.
      if (vercel && key.endsWith(".json")) {
        return await vercel.get(key);
      }
      try {
        const file = await files().download(key, { as: "stream" });
        return { data: file.stream(), contentType: file.type };
      } catch (error) {
        if (error instanceof FilesError && error.code === "NotFound") {
          return null;
        }
        throw error;
      }
    },
    ...(vercel && {
      uploadUrl: vercel.uploadUrl?.bind(vercel),
      head: vercel.head?.bind(vercel),
    }),
  };
};
