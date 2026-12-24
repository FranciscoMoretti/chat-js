import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { assemblies, installMigrations } from "./application-assembly";
import { parseAgentRecipe, recipePath, writeAgentRecipe } from "./agent-recipe";

const nativeFiles = [
  "components.json",
  "package.json",
  "bun.lock",
  "app/globals.css",
  "app/layout.tsx",
  "lib/utils.ts",
  "components/ui/button.tsx",
];
const writeFixture = async (directory: string, artifacts: string[] = []) => {
  await Promise.all(
    [...nativeFiles, ...artifacts].map(async (file) => {
      const target = path.join(directory, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, `original ${file}`);
    })
  );
};

// A fresh scaffold exports known public sources, never local credentials or later edits.
test("recipes retain exact native source and reject changed payloads, missing locks and traversal", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "chatjs-recipe-test-"));
  try {
    await writeFixture(directory);
    await writeFile(
      path.join(directory, ".env.local"),
      "PRIVATE_API_KEY=secret-value"
    );
    await writeAgentRecipe(directory, {
      selection: { plugins: [], tools: [] },
      appearance: ["--preset", "rhea"],
      capabilities: [],
    });
    const source = await readFile(path.join(directory, recipePath), "utf-8");
    const recipe = parseAgentRecipe(JSON.parse(source));
    expect(source).not.toContain("secret-value");
    expect(recipe.version).toBe(2);
    const withSearch = {
      ...recipe,
      selection: { ...recipe.selection, eve: ["tool/web_search"] },
    };
    expect(() =>
      parseAgentRecipe({
        ...withSearch,
        version: 1,
        generator: "chat-js@1.0.0-beta.17",
      })
    ).toThrow("same CLI build");
    expect(() =>
      parseAgentRecipe({
        ...recipe,
        generator: { ...recipe.generator, registry: "0.0.0" },
      })
    ).toThrow("same CLI build");
    expect(() => parseAgentRecipe(withSearch)).toThrow(
      "missing its installed EVE source"
    );
    expect(recipe.native.map((file) => file.path).toSorted()).toEqual(
      nativeFiles.toSorted()
    );
    expect(() =>
      parseAgentRecipe({
        ...recipe,
        native: recipe.native.filter((file) => file.path !== "bun.lock"),
      })
    ).toThrow("missing bun.lock");
    expect(() =>
      parseAgentRecipe({
        ...recipe,
        native: recipe.native.map((file) => ({ ...file, content: "changed" })),
      })
    ).toThrow("changed");
    expect(() =>
      parseAgentRecipe({
        ...recipe,
        native: [
          { ...recipe.native[0], path: "components/ui/../../escape.tsx" },
        ],
      })
    ).toThrow("Invalid native scaffold path");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("only Board replays its database migrations", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "chatjs-board-recipe-"));
  try {
    const migration = "lib/db/migrations/0000_init.sql";
    const artifacts = [migration];
    await writeFixture(directory, artifacts);
    await writeAgentRecipe(directory, {
      selection: {
        app: { kind: "board", backend: "managed" },
        plugins: [],
        tools: [],
      },
      appearance: [],
      capabilities: [],
    });
    const recipe = parseAgentRecipe(
      await Bun.file(path.join(directory, recipePath)).json()
    );
    expect(recipe.artifacts?.map(({ path: file }) => file)).toEqual(
      artifacts.toSorted()
    );
    const replay = path.join(directory, "replay");
    await installMigrations(replay, "bun", assemblies.board.web, recipe);
    expect(await readFile(path.join(replay, migration), "utf-8")).toBe(
      `original ${migration}`
    );
    expect(() =>
      parseAgentRecipe({ ...recipe, selection: { app: { kind: "chat" } } })
    ).toThrow("cannot contain application artifacts");
    for (const file of artifacts) {
      expect(() =>
        parseAgentRecipe({
          ...recipe,
          artifacts: recipe.artifacts?.filter((item) => item.path !== file),
        })
      ).toThrow("missing the Board migration");
    }
    expect(() =>
      parseAgentRecipe({
        ...recipe,
        artifacts: [
          ...(recipe.artifacts ?? []),
          { ...recipe.native[0], path: "agent/agent.ts" },
        ],
      })
    ).toThrow("Invalid Board artifact path");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
