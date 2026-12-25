import type { Body, StoredFile, UploadResult } from "files-sdk";
import { createFileUrl, isFileStorageKey, keyFromFileUrl } from "./file-url";
import { FILE_STORAGE_PREFIX } from "./constants";
import { Files, FilesError } from "files-sdk";
import { nanoid } from "nanoid";

import {
  fileIdsForStorageKeys,
  storageKeyForFile,
} from "./db/file-storage-keys";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { createStorageAdapter } from "@/integrations/providers/storage";
import { getMissingRequirement } from "./config-requirements";
import {
  storageEnvRequirements,
  storageId,
  storageOptions,
} from "@/chatjs/providers/storage-options";

type StorageLookup = (id: string) => string | Promise<string>;

const PATH_SEPARATOR = /[\\/]/u;
const ASCII_CONTROL_CHARACTERS = /[\p{ASCII}&&\p{Control}]/gv;
const FILE_ID_LENGTH = 24;
const INVENTORY_PAGE_SIZE = 100;
const SIGNED_URL_LIFETIME_SECONDS = 300;

/** Check the selected adapter's requirements without opening a storage connection. */
export const isFileStorageConfigured = (): boolean =>
  storageEnvRequirements.every(
    (requirement) => getMissingRequirement(requirement, process.env) === null
  );

let files: Files | undefined;

const createFiles = (): Files =>
  new Files({
    adapter: createStorageAdapter(storageOptions),
    prefix: FILE_STORAGE_PREFIX,
    retries: 2,
  });

const configuredStorageId: string = storageId;
const getFiles = (): Files => {
  if (configuredStorageId === "vercel-blob") {
    // The Vercel OIDC token belongs to the active request and rotates.
    return createFiles();
  }
  files ??= createFiles();
  return files;
};

const sanitizeFilename = (filename: string): string => {
  const basename = filename.split(PATH_SEPARATOR).pop() ?? "";
  const withoutControlCharacters = basename.replaceAll(
    ASCII_CONTROL_CHARACTERS,
    ""
  );
  return withoutControlCharacters.trim() || "file";
};

const createFileId = (): string => nanoid(FILE_ID_LENGTH);

/**
 * Upload using a preallocated key recorded by the caller before external storage I/O.
 * @param {string} key - Registered file identity validated before provider access.
 * @param {string} filename - Original filename sanitized for the stored pathname.
 * @param {Body} body - Upload content consumed by the storage SDK.
 * @param {string | undefined} contentType - Optional MIME override forwarded to storage.
 * @param {object} options - Reuse an earlier upload or the storage lookup bound to the current lock.
 * @returns {Promise<{ contentType: UploadResult["contentType"]; fileId: string; pathname: string; url: string; }>} Registered identity, provider content type, sanitized pathname and application URL.
 */
const uploadFileAtKey = async (
  key: string,
  filename: string,
  body: ReadonlyNativeSurface<Body>,
  contentType?: string,
  options: {
    readonly reuse?: boolean;
    readonly lookup?: StorageLookup;
  } = {}
): Promise<{
  contentType: UploadResult["contentType"];
  fileId: string;
  pathname: string;
  url: string;
}> => {
  if (!isFileStorageKey(key)) {
    throw new Error("Invalid storage key.");
  }
  const pathname = sanitizeFilename(filename);
  const storage = getFiles();
  const storageKey = await (options.lookup ?? storageKeyForFile)(key);
  if (options.reuse === true) {
    try {
      const existing = await storage.head(storageKey);
      return {
        contentType: existing.type,
        fileId: key,
        pathname,
        url: createFileUrl(key),
      };
    } catch (error) {
      if (!(error instanceof FilesError && error.code === "NotFound")) {
        throw error;
      }
    }
  }
  const uploaded = await storage.upload(storageKey, body, {
    contentType,
  });

  return {
    contentType: uploaded.contentType,
    fileId: key,
    pathname,
    url: createFileUrl(key),
  };
};

/**
 * Resolve one provider page at a time, bounding inventory memory and DB queries.
 * @yields {{ pathname: string; uploadedAt: Date; url: string }} Registered file metadata.
 */
const iterateStoredFiles = async function* iterateStoredFiles(): AsyncGenerator<
  { pathname: string; uploadedAt: Date; url: string },
  void,
  unknown
> {
  let cursor: string | undefined;
  do {
    // oxlint-disable-next-line eslint/no-await-in-loop -- The next inventory page needs this page's cursor; resolve only this page's file-ID mapping before yielding and fetching another page.
    const page = await getFiles().list({ cursor, limit: INVENTORY_PAGE_SIZE });
    // oxlint-disable-next-line eslint/no-await-in-loop -- The next inventory page needs this page's cursor; resolve only this page's file-ID mapping before yielding and fetching another page.
    const ids = await fileIdsForStorageKeys(
      page.items.map((file: { readonly key: string }) => file.key)
    );
    for (const file of page.items) {
      const fileId = ids.get(file.key);
      if (typeof fileId === "string" && fileId !== "") {
        yield {
          pathname: fileId,
          uploadedAt: new Date(file.lastModified ?? Date.now()),
          url: createFileUrl(fileId),
        };
      }
    }
    ({ cursor } = page);
  } while (typeof cursor === "string" && cursor !== "");
};

const listFiles = async (): Promise<{
  files: { pathname: string; uploadedAt: Date; url: string }[];
}> => ({
  files: await Array.fromAsync(iterateStoredFiles()),
});
const deleteFilesByUrls = async (urls: readonly string[]): Promise<void> => {
  const keys = [
    ...new Set(
      urls
        .map((url) => keyFromFileUrl(url))
        .filter((key): key is string => key !== null)
    ),
  ];
  if (keys.length === 0) {
    return;
  }

  const result = await getFiles().delete(
    await Promise.all(keys.map(async (key) => await storageKeyForFile(key)))
  );
  const errors = "errors" in result ? (result.errors ?? []) : [];
  if (errors.length > 0) {
    throw new AggregateError(
      errors.map((failure: { readonly error: unknown }) => failure.error),
      `Failed to delete ${errors.length} stored file(s)`
    );
  }
};

const downloadFile = async (
  key: string,
  range?: { readonly start: number; readonly end?: number },
  lookup: StorageLookup = storageKeyForFile
): Promise<StoredFile> =>
  await getFiles().download(await lookup(key), range ? { range } : undefined);

const getFileMetadata = async (
  key: string,
  lookup: StorageLookup = storageKeyForFile
): Promise<StoredFile> => await getFiles().head(await lookup(key));
const storageSupportsRange = (): boolean => getFiles().capabilities.rangeRead;

const getFileProviderUrl = async (key: string): Promise<string | null> => {
  const fileService = getFiles();
  if (!fileService.capabilities.signedUrl.supported) {
    return null;
  }
  const value = await fileService.url(await storageKeyForFile(key), {
    expiresIn: SIGNED_URL_LIFETIME_SECONDS,
  });
  const url = new URL(value);

  if (url.protocol === "http:" || url.protocol === "https:") {
    return value;
  }
  return null;
};

export {
  createFileId,
  uploadFileAtKey,
  iterateStoredFiles,
  listFiles,
  deleteFilesByUrls,
  downloadFile,
  getFileMetadata,
  storageSupportsRange,
  getFileProviderUrl,
};
