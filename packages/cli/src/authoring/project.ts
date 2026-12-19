import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  writeFile,
  lstat,
  rm,
} from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { registrySchema } from "shadcn/schema";
import { z } from "zod";
import ts from "typescript";
import type { AuthoredItem } from "../../../registry/authoring";
import { pluginIdSchema } from "../../../registry/metadata";
import { compileItem } from "./compile";
import { diagnostics } from "./entries";
import { directories } from "../../../registry/item-conventions";

export const project = async (root: string) =>
  z
    .object({ name: pluginIdSchema, homepage: z.url() })
    .parse(
      JSON.parse(await readFile(path.join(root, "registry.json"), "utf-8"))
    );
export const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const children = async (directory: string) => {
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
    .toSorted((a, b) => a.name.localeCompare(b.name));
};

const readSources = async (
  directory: string,
  prefix = ""
): Promise<[string, string][]> => {
  const entries = await children(directory);
  const results = await Promise.all(
    entries.map(async (entry): Promise<[string, string][]> => {
      const name = prefix + entry.name;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return await readSources(file, `${name}/`);
      }
      if (!entry.isFile()) {
        throw new Error(`Expected regular file: ${file}`);
      }
      if (
        !/\.(?:[cm]?[jt]sx?|css|json)$/u.test(name) ||
        /\.(?:test|spec|visual)\.[cm]?[jt]sx?$/u.test(name)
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
    entries.map(async (entry) => {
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

export const buildRegistry = async (root: string) => {
  const config = await project(root);
  const groups = await Promise.all(
    Object.entries(directories).map(
      async ([kind, directory]) =>
        await discover(path.join(root, directory), kind)
    )
  );
  const entries = groups.flat();
  if (!entries.length) {
    throw new Error("Add an item with chat-js registry add first.");
  }
  const program = ts.createProgram(
    entries.map((entry) => entry.file),
    {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
    }
  );
  diagnostics(ts.getPreEmitDiagnostics(program));
  const items = await Promise.all(
    entries.map(async ({ kind, id, file, folder }) => {
      const loaded: unknown = await import(pathToFileURL(file).href);
      const { default: item } = z
        .object({
          default: z.custom<AuthoredItem>(
            (value) =>
              typeof value === "object" &&
              value !== null &&
              "kind" in value &&
              "id" in value &&
              "title" in value
          ),
        })
        .parse(loaded);
      if (
        (item.kind === "plugin" ? (item.itemName ?? item.id) : item.id) !==
          id ||
        (item.kind === "openai-compatible" ? "gateway" : item.kind) !== kind
      ) {
        throw new Error(`Expected ${kind} "${id}" in ${file}`);
      }
      return compileItem(
        item,
        new Map(await readSources(path.join(folder, "src")))
      );
    })
  );
  const output = new Map<string, string>();
  for (const item of items) {
    const file = `${item.name}.json`;
    if (output.has(file) || file === "registry.json") {
      throw new Error(`Duplicate or reserved item name: ${item.name}`);
    }
    output.set(file, json(item));
  }
  const index = registrySchema.parse({
    ...config,
    items: items.map(
      ({ name, title, type, description, meta, registryDependencies }) => ({
        name,
        title,
        type,
        description,
        meta,
        registryDependencies,
      })
    ),
  });
  output.set("registry.json", json(index));
  return output;
};

export const writeRegistry = async (
  root: string,
  output: ReadonlyMap<string, string>
) => {
  const dir = path.join(root, "public", "r");
  await mkdir(dir, { recursive: true });
  const previous = await children(dir);
  const index = previous.find((entry) => entry.name === "registry.json");
  if (
    previous.some((entry) => !entry.isFile()) ||
    (previous.length && !index)
  ) {
    throw new Error("Use a dedicated public/r directory for generated JSON.");
  }
  const owned = new Set(["registry.json"]);
  if (index) {
    const old = registrySchema.parse(
      JSON.parse(await readFile(path.join(dir, index.name), "utf-8"))
    );
    for (const item of old.items) {
      owned.add(`${item.name}.json`);
    }
  }
  if (previous.some((file) => !owned.has(file.name) && output.has(file.name))) {
    throw new Error(
      "A generated file conflicts with an existing file in public/r."
    );
  }
  if (!output.has("registry.json")) {
    throw new Error("Missing registry index.");
  }
  const staging = await mkdtemp(path.join(root, ".chatjs-build-"));
  try {
    for (const [file, content] of output) {
      // oxlint-disable-next-line no-await-in-loop -- Finish all I/O before cleaning up staging on failure.
      await writeFile(path.join(staging, file), content);
    }
    // Retire old files while the old index owns them. Atomically replace
    // the index before installing new files so a retry can always identify them.
    for (const file of previous) {
      if (owned.has(file.name) && !output.has(file.name)) {
        // oxlint-disable-next-line no-await-in-loop -- Stop at the first failed removal.
        await rm(path.join(dir, file.name));
      }
    }
    const install = async (name: string) => {
      await rename(path.join(staging, name), path.join(dir, name));
    };
    await install("registry.json");
    for (const file of output.keys()) {
      if (file !== "registry.json") {
        // oxlint-disable-next-line no-await-in-loop -- Never race cleanup with pending renames.
        await install(file);
      }
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
};
