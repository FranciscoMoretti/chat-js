import { expect, spyOn, test } from "bun:test";
import * as oidc from "@vercel/oidc";
import { createStorageAdapter } from "./storage-provider";

test("reads the current Vercel request token for each Blob adapter", () => {
  const credential = spyOn(oidc, "getVercelOidcTokenSync")
    .mockReturnValueOnce("request-token-first")
    .mockReturnValueOnce("request-token-next");
  try {
    const options = { storeId: "store_teststore" };
    expect(createStorageAdapter(options)).toBeDefined();
    expect(createStorageAdapter(options)).toBeDefined();
    expect(credential).toHaveBeenCalledTimes(2);

    expect(
      createStorageAdapter({ ...options, token: "explicit" })
    ).toBeDefined();
    expect(credential).toHaveBeenCalledTimes(2);
  } finally {
    credential.mockRestore();
  }
});
