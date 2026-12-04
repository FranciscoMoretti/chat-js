import { getVercelOidcTokenSync } from "@vercel/oidc";
import type { VercelBlobAdapterOptions } from "files-sdk/vercel-blob";
import { vercelBlob } from "files-sdk/vercel-blob";

const privateDownloadExpirySeconds = 300;

const readRequestToken = (): string | undefined => {
  try {
    return getVercelOidcTokenSync();
  } catch {
    return undefined;
  }
};

export const createStorageAdapter = (
  options: Readonly<VercelBlobAdapterOptions> = {}
): ReturnType<typeof vercelBlob> => {
  const storeId = options.storeId ?? process.env.BLOB_STORE_ID;
  const hasStoreId = typeof storeId === "string" && storeId !== "";
  const oidcToken =
    options.oidcToken ??
    (options.token === undefined && hasStoreId
      ? readRequestToken()
      : undefined);
  return vercelBlob({
    ...options,
    oidcToken,
    access: "private",
    defaultUrlExpiresIn: privateDownloadExpirySeconds,
  });
};
