import { defineToolItem } from "../authoring";
import { compileItem } from "../scripts/compile";
import { expect, test } from "bun:test";
import { readSources as readTree } from "../scripts/discover";

import path from "node:path";

import { toolDefinitionSchema } from "../metadata";
import { registry } from "../registry";
import { connectedBoardFiles } from "../shared-items";
import { boardChannelItem, nativeRegistryItem } from "../native-registry";

test("portable distributions reuse implementation source and exclude app contributions", async () => {
  const portable = await Promise.all(
    registry.items.map(async (item) => {
      const definition = toolDefinitionSchema.safeParse(item.meta?.chatjs).data;
      if (!definition?.native) {
        expect(nativeRegistryItem(item, new Map())).toBeUndefined();
        return null;
      }
      const sources = new Map(
        await readTree(path.join(import.meta.dir, "tools", item.name, "src"))
      );
      const native = nativeRegistryItem(item, sources);
      if (!native) {
        throw new Error(`Missing portable item: ${item.name}`);
      }
      expect(native.registryDependencies).toBeUndefined();
      expect(
        native.dependencies?.some((dependency) => dependency === "eve")
      ).toBe(true);
      for (const file of native.files ?? []) {
        expect(file.target).toMatch(/^~\/agent\/(?:tools|lib)\//u);
        expect(file.path).not.toMatch(/renderer|chatjs\.json/u);
        if (!file.path.startsWith("entrypoints/")) {
          expect(file.content).toBe(sources.get(file.path.split("/src/")[1]));
        }
      }
      return native.name;
    })
  );
  expect(portable.filter((name) => name !== null).toSorted()).toEqual([
    "deep-research",
  ]);
});

test("Deep Research cannot borrow ChatJS imports or undeclared packages", async () => {
  const name = "deep-research";
  const item = registry.items.find((entry) => entry.name === name);
  if (!item) {
    throw new Error(`Missing ${name}`);
  }
  const sources = new Map(
    await readTree(path.join(import.meta.dir, "tools", item.name, "src"))
  );
  for (const content of [
    'import { cost } from "@/lib/eve/tool-usage";',
    'import { thing } from "unlisted-package";',
  ]) {
    expect(() =>
      nativeRegistryItem(
        item,
        new Map([...sources, ["agent/tools/deepResearch.ts", content]])
      )
    ).toThrow("dependency");
  }
});

test("a standalone tool publishes its own EVE entry without its renderer", () => {
  const tool = defineToolItem({
    id: "example",
    title: "Example",
    native: { layout: "tool", files: ["tool.ts"], dependencies: [] },
  });
  const sources = new Map([
    ["tool.ts", "export const exampleTool = {};"],
    ["renderer.tsx", "export const ExampleRenderer = () => null;"],
  ]);
  const item = compileItem(tool, sources);
  const native = nativeRegistryItem(item, sources);
  expect(native?.files?.map((file) => file.target)).toEqual([
    "~/agent/lib/chatjs/example/tool.ts",
    "~/agent/tools/exampleTool.ts",
  ]);
  expect(native?.files?.[1].content).toContain(
    'export { exampleTool as default } from "../lib/chatjs/example/tool"'
  );
  expect(native?.meta).toBeUndefined();
  sources.set("agent/lib/helper.ts", "export const helper = {};");
  const missing = compileItem(
    { ...tool, native: { layout: "agent", dependencies: [] } },
    sources
  );
  expect(() => nativeRegistryItem(missing, sources)).toThrow(
    "src/agent/tools/"
  );
});

test("native authoring preserves EVE identifiers and ignores publisher-local paths", () => {
  const tool = defineToolItem({
    id: "fetch",
    title: "Fetch",
    native: { layout: "agent", dependencies: ["eve"] },
  });
  const target = "agent/tools/web_fetch.ts";
  const sources = new Map([
    [
      "tool.ts",
      'export { default as fetchTool } from "@/agent/tools/web_fetch";',
    ],
    [target, 'export { default } from "eve/tools/web_fetch";'],
  ]);
  const item = compileItem(tool, sources);
  const definition = toolDefinitionSchema.parse(item.meta?.chatjs);
  const metadata = (files: string[]) => ({
    ...definition,
    native: {
      ...definition.native,
      files,
      fileSources: { "tools/web_fetch.ts": "../private.ts" },
    },
  });
  const parsed = toolDefinitionSchema.parse(metadata(["tools/web_fetch.ts"]));
  expect(parsed.native).toEqual(definition.native);
  expect(
    toolDefinitionSchema.safeParse(metadata(["tools/../web_fetch.ts"])).success
  ).toBe(false);
  expect(nativeRegistryItem(item, sources)?.files).toMatchObject([
    { target: `~/${target}`, content: sources.get(target) },
  ]);
});

test("Board threads installs as plain EVE source with a single channel entry", async () => {
  const item = await boardChannelItem(
    async (file) =>
      await Bun.file(path.join(import.meta.dir, "..", file)).text()
  );
  expect(item.meta).toBeUndefined();
  expect(item.registryDependencies).toBeUndefined();
  expect(item.files?.map((file) => file.target)).toEqual([
    ...connectedBoardFiles.map(
      (file) => `~/agent/lib/board-threads/${path.basename(file)}`
    ),
    "~/agent/lib/board-threads/standalone.ts",
    "~/agent/lib/session/session-policy.ts",
    "~/agent/channels/board-threads.ts",
  ]);
  const error = await boardChannelItem(
    () => 'import {privateKey} from "@/lib/account";'
  ).catch((error_: unknown) => error_);
  expect(error).toBeInstanceOf(Error);
  expect(String(error)).toContain("dependency");
});
