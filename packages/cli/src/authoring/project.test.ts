import { discoverItems, loadItems } from "../../../registry/scripts/discover";
import { compileItem } from "../../../registry/scripts/compile";
import { expect, spyOn, test } from "bun:test";
import { rejects } from "node:assert/strict";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { addItem } from "./scaffold";
import { json, writeRegistry } from "./project";

const output = (name: string) =>
  new Map([
    [`${name}.json`, json({ name })],
    [
      "registry.json",
      json({
        name: "studio",
        homepage: "https://studio.example",
        items: [{ name, type: "registry:item" }],
      }),
    ],
  ]);

test("registry names never become unvalidated item paths", async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), "registry-name-"));
  const configure = async (name: string) => {
    await fs.writeFile(
      path.join(root, "registry.json"),
      json({ name, homepage: "https://studio.example" })
    );
  };
  try {
    await configure("AI/ML API");
    await rejects(addItem(root, "gateway"), /registry add gateway <id>/u);
    await rejects(addItem(root, "gateway", "../outside"));
    expect(await addItem(root, "gateway", "aimlapi")).toBe(
      path.join(root, "gateways", "aimlapi")
    );
    await configure("studio");
    expect(await addItem(root, "tool")).toBe(
      path.join(root, "tools", "studio")
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("registry builds recover from interrupted cleanup without taking over unrelated files", async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), "registry-build-"));
  const dir = path.join(root, "public/r");
  try {
    await writeRegistry(root, output("old"));
    const removal = spyOn(fs, "rm").mockRejectedValueOnce(new Error("busy"));
    try {
      await rejects(writeRegistry(root, output("next")), /busy/u);
    } finally {
      removal.mockRestore();
    }
    await writeRegistry(root, output("next"));
    expect(await fs.readFile(path.join(dir, "next.json"), "utf-8")).toBe(
      json({ name: "next" })
    );
    expect(await fs.readdir(dir)).not.toContain("old.json");
    await fs.writeFile(path.join(dir, "other.json"), "private");
    await rejects(writeRegistry(root, output("other")), /conflicts/u);
    expect(await fs.readFile(path.join(dir, "other.json"), "utf-8")).toBe(
      "private"
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("a directory supplies one identity and app-specific sources stay in their variant", async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), "registry-variants-"));
  const folder = path.join(root, "plugins", "notes");
  const source = async (file: string, contents: string) => {
    const target = path.join(folder, file);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, contents);
  };
  try {
    await source(
      "item.ts",
      `export default {
      kind: "plugin", title: "Notes", dependencies: ["zod"],
      registryDependencies: ["button"],
      apps: {
        chat: {dependencies: ["zod", "drizzle-orm"], registryDependencies: ["button", "dialog"]},
        board: {}
      }
    };`
    );
    await source("src/configuration-schema.ts", "export default {};");
    await source("apps/chat/database/tables.ts", "export const note = {};");
    await source(
      "apps/board/board.slots.tsx",
      "export const ThreadSearch = () => null;"
    );
    const [entry] = await discoverItems(root);
    const loaded = await loadItems(entry);
    const variants = loaded.map(({ item, sources }) =>
      compileItem(item, sources)
    );
    const [chat, board] = variants;
    expect(chat).toMatchObject({
      name: "notes-chat",
      dependencies: ["zod", "drizzle-orm"],
      registryDependencies: ["button", "dialog"],
      meta: {
        chatjs: {
          id: "notes",
          requiresApp: "chat",
          databaseSchemas: ["chatjs/plugins/notes/database/tables.ts"],
        },
      },
    });
    expect(board).toMatchObject({
      name: "notes-board",
      dependencies: ["zod"],
      registryDependencies: ["button"],
      meta: {
        chatjs: {
          id: "notes",
          requiresApp: "board",
          files: [
            "chatjs/plugins/notes/board.slots.tsx",
            "chatjs/plugins/notes/configuration-schema.ts",
          ],
        },
      },
    });
    expect(board.meta?.chatjs).not.toHaveProperty("databaseSchemas");
    expect(chat.meta?.chatjs).not.toHaveProperty("apps");
    await source("apps/third/extra.ts", "export const value = 42;");
    await rejects(loadItems(entry), /apps must match/u);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
