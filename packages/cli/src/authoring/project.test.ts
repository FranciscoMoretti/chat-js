import { expect, spyOn, test } from "bun:test";
import { rejects } from "node:assert/strict";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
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
