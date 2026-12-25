/// <reference lib="es2023" />
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import type { AuthoredItem } from "../authoring";
import { pluginIdSchema } from "../metadata";
import { isTestSource } from "../test-source";
import { directories } from "../item-conventions";

export const children = async (directory: string) => {
  const stat = await lstat(directory).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  });
  if (!stat) {
    return [];
  }
  if (!stat.isDirectory()) {
    throw new Error(`Expected directory, not symlink or file: ${directory}`);
  }
  const list = await readdir(directory, { withFileTypes: true });
  return list
    .filter(
      (entry) => !entry.name.startsWith(".") && entry.name !== "node_modules"
    )
    .toSorted((a, b) => (a.name < b.name ? -1 : Number(a.name > b.name)));
};

export const readSources = async (
  directory: string,
  prefix = ""
): Promise<[string, string][]> => {
  const entries = await children(directory);
  const results = await Promise.all(
    entries.map(async (entry): Promise<[string, string][]> => {
      const name = prefix + entry.name;
      const file = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        throw new Error(`Expected regular file: ${file}`);
      }
      if (entry.name.startsWith("_") || isTestSource(entry.name)) {
        return [];
      }
      if (entry.isDirectory()) {
        return await readSources(file, `${name}/`);
      }
      if (!entry.isFile()) {
        throw new Error(`Expected regular file: ${file}`);
      }
      if (
        (!/\.(?:[cm]?[jt]sx?|css|json)$/u.test(name) && name !== "README.md") ||
        /\.(?:radix|ui-sdk)\.[cm]?[jt]sx?$/u.test(name)
      ) {
        return [];
      }
      return [[name, await readFile(file, "utf-8")]];
    })
  );
  return results.flat();
};

const discover = async (dir: string, kind: string) => {
  const entries = await children(dir);
  return await Promise.all(
    entries
      .filter((entry) => !entry.isFile() && !entry.name.startsWith("_"))
      .map(async (entry) => {
        const id = pluginIdSchema.parse(entry.name);
        const folder = path.join(dir, id);
        const file = path.join(folder, "item.ts");
        const stat = entry.isDirectory() && (await lstat(file));
        if (stat === false || !stat.isFile()) {
          throw new Error(`Expected ${file}`);
        }
        return { kind, id, folder, file };
      })
  );
};

export const discoverItems = async (root: string) => {
  const groups = await Promise.all(
    Object.entries(directories).map(
      async ([kind, directory]) =>
        await discover(path.join(root, directory), kind)
    )
  );
  return groups.flat();
};

const declaration = z.custom<AuthoredItem>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    (value.kind === "plugin" || "id" in value) &&
    "title" in value,
  "Default-export one item from item.ts. For plugin variants, use one definePluginItem call with an apps map."
);

const combine = (shared?: string[], local?: string[]) =>
  shared !== undefined || local !== undefined
    ? [...new Set([...(shared ?? []), ...(local ?? [])])]
    : undefined;

const pluginVariants = (
  plugin: Extract<AuthoredItem, { kind: "plugin" }>,
  folder: string,
  sources: Map<string, string>
) => {
  const { apps, ...common } = plugin;
  const id = pluginIdSchema.parse(common.id ?? folder);
  const targets = new Set(
    [...sources.keys()]
      .filter((name) => name.startsWith("apps/"))
      .map((name) => pluginIdSchema.parse(name.split("/")[1]))
  );
  if (apps === undefined) {
    if (targets.size > 1) {
      throw new Error(`${id}: declare each apps/<app> variant in apps.`);
    }
    const [target] = targets;
    if (
      target !== undefined &&
      common.requiresApp !== undefined &&
      target !== common.requiresApp
    ) {
      throw new Error(`${id}: requiresApp conflicts with apps/${target}.`);
    }
    return [{ ...common, id, requiresApp: target ?? common.requiresApp }];
  }
  const variants = Object.entries(apps);
  if (common.requiresApp !== undefined || common.itemName !== undefined) {
    throw new Error(`${id}: omit requiresApp and itemName when using apps.`);
  }
  if (
    !variants.length ||
    variants.length !== targets.size ||
    variants.some(([app]) => !targets.has(app))
  ) {
    throw new Error(
      `${id}: apps must match the apps/<app> source directories (${[...targets].join(", ")}).`
    );
  }
  return variants.map(([app, fields]) => ({
    ...common,
    ...fields,
    id,
    requiresApp: app,
    dependencies: combine(common.dependencies, fields.dependencies),
    registryDependencies: combine(
      common.registryDependencies,
      fields.registryDependencies
    ),
  }));
};

// Only the author's local build loads item.ts. Registry consumers read JSON.
export const loadItems = async ({
  kind,
  id,
  file,
  folder,
}: Awaited<ReturnType<typeof discoverItems>>[number]) => {
  const loaded: unknown = await import(pathToFileURL(file).href);
  const { default: value } = z.object({ default: declaration }).parse(loaded);
  const directory =
    value.kind === "plugin" ? (value.itemName ?? value.id ?? id) : value.id;
  if (
    directory !== id ||
    (value.kind === "openai-compatible" ? "gateway" : value.kind) !== kind
  ) {
    throw new Error(`Expected ${kind} "${id}" in ${file}`);
  }
  const files = new Map(await readSources(path.join(folder, "src")));
  if (value.kind === "plugin") {
    if ([...files.keys()].some((name) => name.startsWith("apps/"))) {
      throw new Error(`Put plugin variants beside src/ in ${folder}/apps/.`);
    }
    const variants = await readSources(path.join(folder, "apps"), "apps/");
    for (const [name, content] of variants) {
      files.set(name, content);
    }
    return pluginVariants(value, id, files).map((item) => ({
      item,
      sources: files,
    }));
  }
  return [{ item: value, sources: files }];
};
