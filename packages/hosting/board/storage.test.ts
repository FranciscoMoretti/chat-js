import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Files } from "files-sdk";
import { memory } from "files-sdk/memory";
import { createBoardStorage } from "./storage";

test("a private disk Board keeps attachment bytes and private metadata across instances", async () => {
  const diskDirectory = await mkdtemp(path.join(tmpdir(), "board-files-"));
  const storage = () =>
    createBoardStorage({
      provider: "fs",
      storageOptions: {},
      diskDirectory,
      createFiles: () => {
        throw new Error("Unexpected remote storage");
      },
    });
  try {
    await storage().put("board/key", new Uint8Array([1, 2, 3]), "text/plain");
    const [name] = await readdir(diskDirectory);
    expect(name).toMatch(/^[0-9a-f]{64}$/u);
    if (name && process.platform !== "win32") {
      const { mode } = await stat(path.join(diskDirectory, name));
      expect(mode.toString(8).endsWith("00")).toBe(true);
    }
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

test("private Board attachments cannot be written below Next public", () => {
  expect(() =>
    createBoardStorage({
      provider: "fs",
      storageOptions: {},
      diskDirectory: path.resolve("public", "incoming"),
      createFiles: () => {
        throw new Error("Unexpected remote storage");
      },
    })
  ).toThrow("outside the public directory");
});
