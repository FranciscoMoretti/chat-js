import { expect, spyOn, test } from "bun:test";
import * as oidc from "@vercel/oidc";
import * as sdk from "files-sdk/vercel-blob";
import { createStorageAdapter } from "./storage-provider";

test("reads the current Vercel request token for each Blob adapter", () => {
  const credential = spyOn(oidc, "getVercelOidcTokenSync")
    .mockReturnValueOnce("request-token-first")
    .mockReturnValueOnce("request-token-next");
  const blob = spyOn(sdk, "vercelBlob");
  try {
    const options = { storeId: "store_teststore" };
    createStorageAdapter(options);
    createStorageAdapter(options);
    createStorageAdapter({ ...options, oidcToken: "explicit-oidc-token" });
    createStorageAdapter({ ...options, token: "explicit-read-write-token" });
    expect(blob).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ oidcToken: "request-token-first" })
    );
    expect(blob).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ oidcToken: "request-token-next" })
    );
    expect(blob).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ oidcToken: "explicit-oidc-token" })
    );
    expect(blob).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({ token: "explicit-read-write-token" })
    );
    expect(credential).toHaveBeenCalledTimes(2);
  } finally {
    blob.mockRestore();
    credential.mockRestore();
  }
});
