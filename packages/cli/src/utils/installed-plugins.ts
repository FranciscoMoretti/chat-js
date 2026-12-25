import ts from "typescript";
import { slotExports } from "../../../registry/scripts/ui-slots";
import {
  reservedPluginFiles,
  slotSurface,
  slotModules,
} from "../../../registry/plugin-entry";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  pluginDefinitionSchema,
  pluginIdSchema,
} from "../../../registry/metadata";
import type { PluginDefinition } from "../../../registry/metadata";
import { readRetainedSchemas } from "./retained-plugin-schemas";
import { assertCurrentInstallationLayout } from "./installation-layout";
import { preflight } from "./preflight";

// Read the staged source for target checks and upgrades, and the developer's
// edited copy for sync. Neither path loads the plugin.
export const installedSlots = (
  cwd: string,
  plugin: PluginDefinition,
  proposed?: ReadonlyMap<string, string>
) =>
  slotModules(plugin).map(({ file, surface }) => {
    const relative = `chatjs/plugins/${plugin.id}/${file}`;
    const target = path.join(cwd, relative);
    const content = proposed?.get(target) ?? ts.sys.readFile(target);
    if (content === undefined) {
      throw new Error(`Missing slot module: ${relative}`);
    }
    return {
      surface,
      file: relative,
      target: `integrations/${surface}/slots.tsx`,
      source: `@/${relative.slice(0, -4)}`,
      names: slotExports(relative, content),
    };
  });

const pluginSourceFiles = (definition: PluginDefinition): string[] => [
  ...new Set([
    ...definition.files,
    ...(definition.sessionAuthenticator === undefined
      ? []
      : [`chatjs/plugins/${definition.id}/auth/session-profile.ts`]),
  ]),
];

// A descriptor establishes the plugin root. Local entry files affect wiring only:
// never rewrite the descriptor or claim the file in an installation receipt.
export const discoverPluginEntries = async (
  cwd: string,
  definition: PluginDefinition,
  proposed?: ReadonlyMap<string, string>
): Promise<PluginDefinition> => {
  const root = `chatjs/plugins/${definition.id}`;
  const directories = new Set(
    reservedPluginFiles.map((file) => path.posix.dirname(file))
  );
  // Validate parents before reading them. Only inspect directories with known entries.
  await preflight(
    cwd,
    [...directories].map((dir) => path.posix.join(root, dir, ".entry-check"))
  );
  const folder = path.join(cwd, root);
  const proposedPaths = new Set(
    Array.from(proposed?.keys() ?? [], (file) => path.normalize(file))
  );
  const files = await Promise.all(
    [...directories].map(async (dir) => {
      const entries = await readdir(path.join(folder, dir)).catch(
        (error: unknown) => {
          if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          ) {
            return [];
          }
          throw error;
        }
      );
      return entries.map((name) => path.posix.join(dir, name));
    })
  );
  const names = new Set(files.flat());
  for (const target of proposedPaths) {
    names.add(path.relative(folder, target).split(path.sep).join("/"));
  }
  const extra = [
    ...reservedPluginFiles,
    ...[...names].filter((name) => slotSurface(name) !== undefined),
  ]
    .filter((file) => names.has(file))
    .map((file) => `${root}/${file}`)
    .filter((file) => !definition.files.includes(file));
  if (extra.length === 0) {
    return definition;
  }
  await preflight(cwd, extra);
  return { ...definition, files: [...definition.files, ...extra] };
};

const readPluginDescriptors = async (
  cwd: string,
  replacing: ReadonlySet<string> = new Set()
): Promise<PluginDefinition[]> => {
  await assertCurrentInstallationLayout(cwd);
  // Validate the parent before readdir can traverse it.
  await preflight(cwd, ["chatjs/plugins/.descriptor-check"]);
  const entries = await readdir(path.join(cwd, "chatjs/plugins"), {
    withFileTypes: true,
  }).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  });
  const retained = await readRetainedSchemas(cwd);
  const plugins = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .filter((entry) => !replacing.has(entry.name))
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map(async (entry) => {
        const id = pluginIdSchema.parse(entry.name);
        const descriptor = `chatjs/plugins/${id}/plugin.json`;
        await preflight(cwd, [descriptor]);
        const content = await readFile(
          path.join(cwd, descriptor),
          "utf-8"
        ).catch((error: unknown) => {
          if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          ) {
            if (Object.hasOwn(retained, id)) {
              return null;
            }
            throw new Error(
              `${id} is missing its descriptor: ${descriptor}. Run chat-js add ${id} to complete installation.`
            );
          }
          throw error;
        });
        if (content === null) {
          return null;
        }
        const definition = pluginDefinitionSchema.parse(JSON.parse(content));
        if (definition.id !== id) {
          throw new Error(
            `Plugin descriptor id must match its directory: ${id}`
          );
        }
        const files = pluginSourceFiles(definition);
        // Explicit framework adapters may live outside the plugin directory.
        for (const file of files) {
          if (
            !file.startsWith(`chatjs/plugins/${id}/`) &&
            !file.startsWith("app/") &&
            !file.startsWith("agent/")
          ) {
            throw new Error(`Plugin ${id} cannot claim host source: ${file}`);
          }
        }
        await preflight(cwd, files);
        return await discoverPluginEntries(cwd, definition);
      })
  );
  return plugins.filter((plugin) => plugin !== null);
};
const readInstalledPlugins = async (
  cwd: string,
  replacing: ReadonlySet<string> = new Set()
): Promise<PluginDefinition[]> => {
  const plugins = await readPluginDescriptors(cwd, replacing);
  await Promise.all(
    plugins.flatMap((plugin) =>
      pluginSourceFiles(plugin).map(async (file) => {
        try {
          await readFile(path.join(cwd, file));
        } catch (error) {
          if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          ) {
            throw new Error(
              `${plugin.id} installation is incomplete. Missing: ${file}. Run chat-js add ${plugin.id}.`,
              { cause: error }
            );
          }
          throw error;
        }
      })
    )
  );
  return plugins;
};
export { readInstalledPlugins, readPluginDescriptors, pluginSourceFiles };
