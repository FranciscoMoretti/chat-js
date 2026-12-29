import { expect, test } from "vitest";
import { createStorageAdapter } from "./storage";
import { storageOptions } from "./storage-options";

test("the demo signs private Neon reads for the selected bucket", async () => {
  const adapter = createStorageAdapter({
    ...storageOptions,
    endpoint: "https://storage.example.com",
    accessKeyId: "test",
    secretAccessKey: "fixture",
    region: "eu-central-1",
  });
  const url = new URL(
    await adapter.url("chat/objects/test", { expiresIn: 300 })
  );
  expect(url.origin).toBe("https://storage.example.com");
  expect(url.pathname).toBe("/chatjs-demo-files/chat/objects/test");
  expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
  expect(url.searchParams.has("X-Amz-Signature")).toBe(true);
});
