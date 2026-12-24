/// <reference lib="es2023" />
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import type { AuthoredItem } from "../authoring";
import { pluginIdSchema } from "../metadata";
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
      if (
        entry.name.startsWith("_") ||
        ["tests", "test", "fixtures"].includes(entry.name)
      ) {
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
        /\.(?:test|spec|visual|stories|radix|ui-sdk)\.[cm]?[jt]sx?$/u.test(name)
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
    "id" in value &&
    "title" in value
);

// Only the author's local build loads item.ts. Registry consumers read JSON.
export const loadItems = async ({
  kind,
  id,
  file,
  folder,
}: Awaited<ReturnType<typeof discoverItems>>[number]) => {
  const loaded: unknown = await import(pathToFileURL(file).href);
  const { default: value } = z
    .object({ default: z.union([declaration, z.array(declaration).min(1)]) })
    .parse(loaded);
  const items = Array.isArray(value) ? value : [value];
  const files = new Map(await readSources(path.join(folder, "src")));
  if (kind === "plugin") {
    if ([...files.keys()].some((name) => name.startsWith("apps/"))) {
      throw new Error(`Put plugin variants beside src/ in ${folder}/apps/.`);
    }
    const variants = await readSources(path.join(folder, "apps"), "apps/");
    for (const [name, content] of variants) {
      if (files.has(name)) {
        throw new Error(`Duplicate source in ${file}: ${name}`);
      }
      files.set(name, content);
    }
  }
  const sources = new Map(files);
  for (const name of files.keys()) {
    if (!name.endsWith(".native.ts")) {
      continue;
    }
    if (
      !name.startsWith("agent/") ||
      !files.has(name.replace(/\.native\.ts$/u, ".ts")) ||
      !items.every(
        (item) => item.kind === "tool" && item.native?.layout === "agent"
      )
    ) {
      throw new Error(`Unexpected native override: ${name}`);
    }
    sources.delete(name);
  }
  return items.map((item) => {
    if (
      (item.kind === "plugin" ? (item.itemName ?? item.id) : item.id) !== id ||
      (item.kind === "openai-compatible" ? "gateway" : item.kind) !== kind ||
      (Array.isArray(value) &&
        (item.kind !== "plugin" ||
          item.requiresApp === undefined ||
          ![...sources.keys()].some((name) =>
            name.startsWith(`apps/${item.requiresApp}/`)
          )))
    ) {
      throw new Error(`Expected ${kind} "${id}" in ${file}`);
    }
    return { item, sources, files };
  });
};
