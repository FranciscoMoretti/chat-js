import { planEnvironment } from "./environment-example";
import { readToolSources } from "./sync-tools";
import { isDeepStrictEqual } from "node:util";
import { installationActivation } from "./installation-activation";
import { existsSync } from "node:fs";
import { runCommand } from "./run-command";
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pluginIdSchema } from "../../../registry/metadata";
import { directoryFiles, optionalFile } from "./installation-files";
import { readInstalledPlugins } from "./installed-plugins";
import {
  assertNoRemovedImports,
  findSourceReferences,
  schemaSourceClosure,
} from "./plugin-source-references";
import { preflight } from "./preflight";
import {
  readRetainedSchemas,
  retainedSchemasFile,
} from "./retained-plugin-schemas";
import {
  hash,
  readReceipt,
  receiptFile,
  readSourceBaselines,
  sourceBaselineFile,
  sourceHashes,
} from "./source-receipt";
import { planPluginRegistrations } from "./sync-plugins";
import { writeGeneratedFiles } from "./write-generated-files";

// Use the project's formatter and configuration when installed. Removal also
// works in source-only projects, where the JSON writer provides the fallback.
const formatRetainedSchemas = async (cwd: string): Promise<void> => {
  let directory = path.resolve(cwd);
  const binary = "node_modules/oxfmt/bin/oxfmt";
  while (!existsSync(path.join(directory, binary))) {
    const parent = path.dirname(directory);
    if (parent === directory) {
      return;
    }
    directory = parent;
  }
  await runCommand(
    process.execPath,
    [path.join(directory, binary), "--write", retainedSchemasFile],
    cwd
  );
};

const sharedSource = /^chatjs\/(?:ui|shared)\/.+\.tsx?$/u;

// Only retire unchanged registry files whose last importer is being removed.
// A local use, a retained schema or another feature keeps its whole dependency chain.
const planSharedSources = async (
  cwd: string,
  receipt: Readonly<Record<string, string>>,
  retiring: readonly string[]
) => {
  const tracked = Object.keys(receipt).filter((file) =>
    sharedSource.test(file)
  );
  if (tracked.length === 0) {
    return { unused: [], retained: [] };
  }
  await preflight(cwd, tracked);
  const hashes = await sourceHashes(cwd, tracked);
  const unchanged = new Set(
    hashes.flatMap(([file, digest]) => (digest === receipt[file] ? [file] : []))
  );
  const importers = new Map<string, Set<string>>();
  const present = new Set(
    hashes.flatMap(([file, digest]) => (digest === null ? [] : [file]))
  );
  for (const { file, target } of await findSourceReferences(cwd, present)) {
    const consumers = importers.get(target) ?? new Set<string>();
    consumers.add(file);
    importers.set(target, consumers);
  }
  const removed = new Set(retiring);
  const touched = new Set<string>();
  // Files with no known importers, including separately installed items, stay put.
  for (const file of removed) {
    for (const [target, consumers] of importers) {
      if (consumers.delete(file)) {
        touched.add(target);
        if (consumers.size === 0 && unchanged.has(target)) {
          removed.add(target);
        }
      }
    }
  }
  const affected = [...touched].toSorted();
  return {
    unused: affected.filter((file) => removed.has(file)),
    retained: affected
      .filter((file) => !removed.has(file))
      .map((file) => ({
        file,
        modified: !unchanged.has(file),
        consumers: [...(importers.get(file) ?? [])].toSorted(),
      })),
  };
};

export const planPluginRemoval = async (
  cwd: string,
  ids: readonly string[]
) => {
  const selected = new Set(ids.map((id) => pluginIdSchema.parse(id)));
  if (selected.size === 0) {
    throw new Error("Select at least one installed plugin.");
  }
  const plugins = await readInstalledPlugins(cwd);
  for (const id of selected) {
    if (!plugins.some((plugin) => plugin.id === id)) {
      throw new Error(`Plugin is not installed: ${id}`);
    }
  }
  const remaining = plugins.filter((plugin) => !selected.has(plugin.id));
  const retiring = plugins.filter((plugin) => selected.has(plugin.id));
  const retained = await readRetainedSchemas(cwd);
  const preserved = new Set<string>();
  const candidates = new Set<string>();
  for (const plugin of retiring) {
    // oxlint-disable-next-line no-await-in-loop -- Validate each owned directory before enumerating it.
    await preflight(cwd, [`chatjs/plugins/${plugin.id}/plugin.json`]);
    // oxlint-disable-next-line no-await-in-loop -- Collect complete ownership including local files before preparing the transaction.
    const files = await directoryFiles(cwd, `chatjs/plugins/${plugin.id}`);
    for (const file of [...files, ...plugin.files]) {
      // A publisher may spell a declared path differently from readdir
      // (e.g. ./helper.ts). Retire each physical path only once.
      candidates.add(path.posix.normalize(file));
    }
    if (plugin.databaseSchemas && plugin.databaseSchemas.length > 0) {
      retained[plugin.id] = plugin.databaseSchemas;
      // oxlint-disable-next-line no-await-in-loop -- Compute the plugin's schema closure before deciding which of its files can retire.
      for (const file of await schemaSourceClosure(
        cwd,
        plugin.databaseSchemas,
        plugin.id
      )) {
        preserved.add(file);
      }
    }
  }
  for (const plugin of remaining) {
    for (const file of plugin.files) {
      if (candidates.has(path.posix.normalize(file))) {
        throw new Error(
          `Cannot remove shared source ${file}; also owned by ${plugin.id}.`
        );
      }
    }
  }
  const receipt = await readReceipt(cwd);
  const retiringFiles = [...candidates].filter((file) => !preserved.has(file));
  const { unused: shared, retained: retainedShared } = await planSharedSources(
    cwd,
    receipt,
    retiringFiles
  );
  for (const file of shared) {
    candidates.add(file);
  }
  const files = [...retiringFiles, ...shared].toSorted();
  await preflight(cwd, files);
  const registrations = await planPluginRegistrations(cwd, remaining, {
    retainedSchemas: retained,
  });
  const { definitions } = await readToolSources(cwd);
  const example = await planEnvironment(cwd, remaining, definitions);
  if (example !== null) {
    registrations.set(".env.example", example);
  }
  await assertNoRemovedImports(
    cwd,
    new Set(files),
    new Set(registrations.keys())
  );
  const baselines = await readSourceBaselines(cwd);
  const normalizedReceipt = new Map(
    Object.entries(receipt).map(([file, digest]) => [
      path.posix.normalize(file),
      digest,
    ])
  );
  const keepSource = ([file]: readonly [string, string]): boolean => {
    const target = path.posix.normalize(file);
    return !candidates.has(target) || preserved.has(target);
  };
  const modified: string[] = [];
  const originals = new Map<string, Buffer>();
  await Promise.all(
    files.map(async (file) => {
      const source = await optionalFile(path.join(cwd, file));
      if (source) {
        originals.set(file, source);
        if (normalizedReceipt.get(file) !== hash(source)) {
          modified.push(file);
        }
      }
    })
  );
  registrations.set(
    retainedSchemasFile,
    `${JSON.stringify(retained, null, 2)}\n`
  );
  registrations.set(
    receiptFile,
    `${JSON.stringify(Object.fromEntries(Object.entries(receipt).filter(keepSource)), null, 2)}\n`
  );
  if (Object.keys(baselines).length > 0) {
    registrations.set(
      sourceBaselineFile,
      `${JSON.stringify(Object.fromEntries(Object.entries(baselines).filter(keepSource)), null, 2)}\n`
    );
  }
  return {
    ids: [...selected],
    retainedShared,
    activation: retiring.map((plugin) => ({
      id: plugin.id,
      ...installationActivation(plugin, plugin.files),
    })),
    files,
    modified: modified.toSorted(),
    preserved: [...preserved].toSorted(),
    registrations,
    originals,
  };
};

/** Removal is planned before mutation and rolled back on registration failure. */
export const removePlugins = async (
  cwd: string,
  ids: readonly string[],
  options: Readonly<{
    backup?: boolean;
    dryRun?: boolean;
    reviewed?: Awaited<ReturnType<typeof planPluginRemoval>>;
  }> = {}
) => {
  const plan = await planPluginRemoval(cwd, ids);
  if (options.dryRun === true) {
    return { ...plan, backup: undefined };
  }
  if (options.reviewed && !isDeepStrictEqual(plan, options.reviewed)) {
    throw new Error(
      "Installation changed since the removal preview. Review the new plan before removing plugins. Nothing was removed."
    );
  }
  if (plan.modified.length > 0 && options.backup !== true) {
    throw new Error(
      `Modified or untracked plugin source:\n${plan.modified.join("\n")}\nReview with --dry-run, then use --backup to preserve these files outside active source. Nothing was removed.`
    );
  }
  const backup = `chatjs/removed-plugins/${randomUUID()}`;
  const updates = [...plan.registrations.keys()];
  await preflight(cwd, [
    ...updates,
    ...plan.files.map((file) => `${backup}/${file}.bak`),
  ]);
  const previous = new Map(
    await Promise.all(
      updates.map(
        async (file) =>
          [file, await optionalFile(path.join(cwd, file))] as const
      )
    )
  );
  const moved: string[] = [];
  try {
    for (const [file, source] of plan.originals) {
      // oxlint-disable-next-line no-await-in-loop -- Recheck each file immediately before moving it; never discard an edit made since planning.
      const current = await optionalFile(path.join(cwd, file));
      if (!current || hash(current) !== hash(source)) {
        throw new Error(
          `${file} changed during removal; retry after reviewing it.`
        );
      }
      const target = path.join(cwd, backup, `${file}.bak`);
      // oxlint-disable-next-line no-await-in-loop -- Record each move before proceeding so rollback restores exactly what moved.
      await mkdir(path.dirname(target), { recursive: true });
      // oxlint-disable-next-line no-await-in-loop -- See transaction ordering above.
      await rename(path.join(cwd, file), target);
      moved.push(file);
    }
    await writeGeneratedFiles(cwd, plan.registrations);
    await formatRetainedSchemas(cwd);
  } catch (error) {
    const restored = await Promise.allSettled([
      ...moved.map(async (file) => {
        await rename(
          path.join(cwd, backup, `${file}.bak`),
          path.join(cwd, file)
        );
      }),
      ...[...previous].map(async ([file, source]) => {
        if (source) {
          await mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
          await writeFile(path.join(cwd, file), source);
        } else {
          await rm(path.join(cwd, file), { force: true });
        }
      }),
    ]);
    const failures = restored.filter((result) => result.status === "rejected");
    throw new Error(
      `Plugin removal failed. ${failures.length ? `Recovery required; preserve ${backup}.` : "Previous source and registrations restored."} ${String(error)}`,
      { cause: error }
    );
  }
  // Only empty directories are removed; retained schemas and unknown files survive.
  const directories = new Set<string>();
  for (const file of plan.files) {
    let directory = path.posix.dirname(file);
    while (directory !== ".") {
      directories.add(directory);
      directory = path.posix.dirname(directory);
    }
  }
  for (const directory of [...directories].toSorted(
    (a, b) => b.length - a.length
  )) {
    // oxlint-disable-next-line no-await-in-loop -- Children must be empty before their parents can be removed.
    await rmdir(path.join(cwd, directory)).catch((error: unknown) => {
      if (!(
        error instanceof Error &&
        "code" in error &&
        ["ENOENT", "ENOTEMPTY"].includes(String(error.code))
      )) {
        throw error;
      }
    });
  }
  if (options.backup !== true) {
    await rm(path.join(cwd, backup), { recursive: true, force: true });
  }
  return { ...plan, backup: options.backup === true ? backup : undefined };
};
