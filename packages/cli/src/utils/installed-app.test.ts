import { rejects } from "node:assert/strict";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { installedApp, installedWebApp } from "./installed-app";

test("commands require a valid app identity and never infer it from the recipe", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-identity-"));
  const write = async (chatjs: unknown) =>
    await Bun.write(
      path.join(root, "package.json"),
      JSON.stringify({ chatjs })
    );
  try {
    await Bun.write(
      path.join(root, "chatjs/agent-recipe.json"),
      JSON.stringify({ selection: { app: { kind: "chat" } } })
    );
    await Promise.all(
      [
        undefined,
        {},
        { app: "unknown" },
        { app: "chat", modelIds: ["stale"] },
        { app: "board", backend: "other" },
        { app: "chat", backend: "postgres" },
      ].map(async (chatjs, index) => {
        const dir = path.join(root, String(index));
        await Bun.write(
          path.join(dir, "package.json"),
          JSON.stringify({ chatjs })
        );
        await Bun.write(
          path.join(dir, "chatjs/agent-recipe.json"),
          JSON.stringify({ selection: { app: { kind: "chat" } } })
        );
        await rejects(installedApp(dir), /chatjs.*package\.json/u);
      })
    );
    await write({ app: "board", backend: "postgres" });
    expect(await installedApp(root)).toEqual({
      kind: "board",
      backend: "postgres",
    });
    await write({ app: "none" });
    expect(await installedWebApp(root)).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
