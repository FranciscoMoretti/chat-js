import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Files } from "files-sdk";
import { memory } from "files-sdk/memory";
import { createBoardStorage } from "./storage";

test("a self-hosted memory Board keeps attachment bytes and private metadata across instances", async () => {
  const diskDirectory = await mkdtemp(path.join(tmpdir(), "board-files-"));
  const storage = () =>
    createBoardStorage({
      provider: "memory",
      storageOptions: {},
      diskDirectory,
      createFiles: () => {
        throw new Error("Unexpected remote storage");
      },
    });
  try {
    await storage().put("board/key", new Uint8Array([1, 2, 3]), "text/plain");
    const reopened = await storage().get("board/key");
    expect(reopened?.contentType).toBe("text/plain");
    expect(reopened?.data).toEqual(Buffer.from([1, 2, 3]));
    expect(await storage().get("board/absent")).toBeNull();
  } finally {
    await rm(diskDirectory, { recursive: true, force: true });
  }
});

test.each([
  ["cloudinary", { type: "authenticated" }],
  ["uploadthing", { acl: "private" }],
  ["memory", {}],
] as const)(
  "%s receives the Board attachment privacy options",
  async (provider, expected) => {
    const options: unknown[] = [];
    const storage = createBoardStorage({
      provider,
      storageOptions: {},
      createFiles: (privacy) => {
        options.push(privacy);
        return new Files({ adapter: memory() });
      },
    });
    await storage.put("board/key", new Uint8Array([1]), "text/plain");
    const stored = await storage.get("board/key");
    expect(stored?.contentType).toBe("text/plain");
    expect(options).toEqual([expected]);
  }
);
