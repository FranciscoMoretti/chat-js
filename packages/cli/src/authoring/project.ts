import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  writeFile,
  rm,
} from "node:fs/promises";
import path from "node:path";

import { registrySchema } from "shadcn/schema";
import { z } from "zod";
import ts from "typescript";
import { nativeRegistryItem } from "../../../registry/native-registry";
import { pluginSelectors } from "../../../registry/plugin-integrations";
import { pluginDefinitionSchema } from "../../../registry/metadata";
import { registryNameSchema } from "../../../registry/registry-source";
import { compileItem } from "../../../registry/scripts/compile";
import { diagnostics } from "../../../registry/scripts/entries";
import {
  children,
  discoverItems,
  loadItems,
} from "../../../registry/scripts/discover";

export const project = async (root: string) =>
  z
    .object({ name: registryNameSchema, homepage: z.url() })
    .parse(
      JSON.parse(await readFile(path.join(root, "registry.json"), "utf-8"))
    );
export const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export const buildRegistry = async (root: string) => {
  const config = await project(root);
  const entries = await discoverItems(root);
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
  const groups = await Promise.all(entries.map(loadItems));
  const declarations = groups.flat();
  const items = declarations.flatMap(({ item, sources }) => {
    const compiled = compileItem(item, sources);
    const native = nativeRegistryItem(compiled, sources);
    return native
      ? [compiled, { ...native, name: `${native.name}-eve` }]
      : [compiled];
  });
  const plugins = items.flatMap((item) => {
    const definition = pluginDefinitionSchema.safeParse(item.meta?.chatjs);
    return definition.success
      ? [{ name: item.name, meta: { chatjs: definition.data } }]
      : [];
  });
  items.push(...pluginSelectors(plugins));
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
