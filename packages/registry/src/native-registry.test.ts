import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { RegistryItem } from "shadcn/schema";
import { agentCapabilitySchema, toolDefinitionSchema } from "../metadata";
import { registry } from "../registry";
import { nativeRegistryItem } from "../native-registry";

const readSources = async (item: RegistryItem) =>
  new Map(
    await Promise.all(
      (item.files ?? []).map(
        async (file) =>
          [
            file.target?.replace(/^~\//u, "") ?? file.path,
            await readFile(
              path.resolve(import.meta.dir, "..", file.path),
              "utf-8"
            ),
          ] as const
      )
    )
  );

test("portable distributions reuse implementation source and exclude app contributions", async () => {
  const portable = await Promise.all(
    registry.items.map(async (item) => {
      const definition = toolDefinitionSchema.safeParse(item.meta?.chatjs).data;
      if (!definition?.native) {
        expect(nativeRegistryItem(item, new Map())).toBeUndefined();
        return null;
      }
      const sources = await readSources(item);
      const native = nativeRegistryItem(item, sources);
      if (!native) {
        throw new Error(`Missing portable item: ${item.name}`);
      }
      expect(native.registryDependencies).toBeUndefined();
      expect(
        native.dependencies?.some((dependency) => dependency.startsWith("eve@"))
      ).toBe(true);
      for (const file of native.files ?? []) {
        expect(file.target).toMatch(/^~\/agent\/(?:tools|lib)\//u);
        expect(file.path).not.toMatch(/renderer|chatjs\.json/u);
        if (!file.path.startsWith("entrypoints/")) {
          const override = Object.values(
            definition.native.fileSources ?? {}
          ).includes(file.path);
          expect(file.content).toBe(
            override
              ? readFileSync(
                  path.resolve(import.meta.dir, "..", file.path),
                  "utf-8"
                )
              : (sources.get(file.target?.replace(/^~\//u, "") ?? "") ??
                  sources.get(
                    `chatjs/tools/${item.name}/${path.basename(file.path)}`
                  ))
          );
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
  const sources = await readSources(item);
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

test("both Deep Research distributions advertise the same supported execution identities", async () => {
  const item = registry.items.find((entry) => entry.name === "deep-research");
  if (!item) {
    throw new Error("Missing Deep Research item");
  }
  const sources = await readSources(item);
  const native = nativeRegistryItem(item, sources);
  for (const distribution of [item, native]) {
    expect(
      agentCapabilitySchema.parse(distribution?.meta?.chatjsCapability)
    ).toEqual({
      contractVersion: 1,
      executionIdentities: ["user", "service"],
    });
  }
  const previous = {
    ...item,
    meta: { chatjs: toolDefinitionSchema.parse(item.meta?.chatjs) },
  };
  expect(
    nativeRegistryItem(previous, sources)?.meta?.chatjsCapability
  ).toBeUndefined();
});
