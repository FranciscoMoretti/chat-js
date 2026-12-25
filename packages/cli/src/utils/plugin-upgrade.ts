import { hasValueExport } from "../../../registry/scripts/entries";
import { localImportTarget } from "../../../registry/src/ownership-imports";
import { projectConfig } from "./project-imports";
import { checkTargetImports } from "../authoring/target-imports";
import { checkUpgradeDependencies } from "./installation-dependencies";
import { planPluginRegistrations } from "./sync-plugins";
import {
  discoverPluginEntries,
  installedSlots,
  pluginSourceFiles,
  readInstalledPlugins,
} from "./installed-plugins";
import { lstat, readFile, stat } from "node:fs/promises";
import { createPatch } from "diff";
import path from "node:path";
import ts from "typescript";
import { isDeepStrictEqual } from "node:util";
import { resolveItemPayload } from "#cli/registry/resolved-items";
import { pluginDefinitionSchema } from "../../../registry/metadata";
import { optionalFile } from "./installation-files";
import type { planInstallation } from "./installation-plan";
import { preflight } from "./preflight";
import { hash, readReceipt, readSourceBaselines } from "./source-receipt";
import { assertUiCompatibility } from "./ui-compatibility";

// Receipts retain the publisher's path, while ownership and compiler lookups
// must agree on when two paths refer to the same destination.
const pathKey = (file: string) => {
  const normalized = path.normalize(file);
  return ts.sys.useCaseSensitiveFileNames
    ? normalized
    : normalized.toLowerCase();
};

// Check the proposed source against the actual app, including customized types,
// aliases and re-exports. No plugin code runs and no temporary app is written.
const pluginProgram = (
  cwd: string,
  proposed: ReadonlyMap<string, string>,
  importTargets?: readonly string[]
) => {
  const config = projectConfig(cwd, importTargets === undefined);
  const host = ts.createCompilerHost(config.options);
  const files = new Map(
    [...proposed].map(([file, text]) => [pathKey(file), text])
  );
  const directories = new Set<string>();
  for (const file of files.keys()) {
    let parent = path.dirname(file);
    while (parent !== pathKey(cwd) && parent !== path.dirname(parent)) {
      directories.add(parent);
      parent = path.dirname(parent);
    }
  }
  host.directoryExists = (dir) =>
    directories.has(pathKey(dir)) || ts.sys.directoryExists(dir);
  host.fileExists = (file) =>
    files.has(pathKey(file)) || ts.sys.fileExists(file);
  host.readFile = (file) => files.get(pathKey(file)) ?? ts.sys.readFile(file);
  const roots = [...proposed.keys()].filter((file) =>
    /\.[cm]?[jt]sx?$/u.test(file)
  );
  const program = ts.createProgram(
    [...new Set([...config.fileNames, ...roots, ...(importTargets ?? [])])],
    config.options,
    host
  );
  return { program, host };
};

export const checkPluginTypes = (
  cwd: string,
  files: ReadonlyMap<string, string>,
  inspect?: (program: ts.Program, host: ts.CompilerHost) => void
): void => {
  const { program, host } = pluginProgram(cwd, files);
  inspect?.(program, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) {
    throw new Error(
      `The proposed app does not type-check. Resolve these errors in your app or choose a compatible plugin release before installing.\n${ts.formatDiagnostics(diagnostics, host)}`
    );
  }
};

// Recheck real host source and regenerated registrations under the write
// lock before publishing a receipt. The user may edit the app during review.
export const checkInstalledUpgrade = (cwd: string): void => {
  checkPluginTypes(cwd, new Map());
};

type Plan = Awaited<ReturnType<typeof planInstallation>>;

const checkHostBinding = (
  cwd: string,
  checker: ts.TypeChecker,
  statement: ts.ImportDeclaration | ts.ExportDeclaration,
  file: string,
  native: ReadonlySet<string>
) => {
  const specifier = statement.moduleSpecifier;
  if (!specifier || !ts.isStringLiteral(specifier)) {
    return;
  }
  const library = checker.getSymbolAtLocation(specifier);
  // Resolve custom path mappings through the same program that checks ownership.
  // A package dependency may only become available during installation.
  if (
    !specifier.text.startsWith("@/") &&
    library?.declarations?.some(
      (node) =>
        localImportTarget(path.relative(cwd, node.getSourceFile().fileName)) !==
        undefined
    ) !== true
  ) {
    return;
  }
  // shadcn materializes declared UI primitives only when add runs.
  if (!library && native.has(specifier.text)) {
    return;
  }
  const names = new Set(
    library
      ? checker.getExportsOfModule(library).map((symbol) => symbol.name)
      : []
  );
  const bindings = ts.isImportDeclaration(statement)
    ? statement.importClause?.namedBindings
    : statement.exportClause;
  const missing =
    bindings && (ts.isNamedImports(bindings) || ts.isNamedExports(bindings))
      ? bindings.elements.find(
          (item) => !names.has((item.propertyName ?? item.name).text)
        )
      : undefined;
  if (!library || missing) {
    throw new Error(
      `${file} requires ${missing ? (missing.propertyName ?? missing.name).text : "a module"} from ${specifier.text}. Restore this host interface or install a compatible plugin release. No source was installed.`
    );
  }
};

// New package dependencies may not exist yet. Check application exports and
// ownership against the files add will keep, without requiring a full build.
export const checkHostImports = async (
  cwd: string,
  plan: Plan,
  overwrite: boolean
): Promise<void> => {
  const candidates = new Map<string, string>();
  for (const item of plan.items) {
    for (const file of item.files ?? []) {
      if (
        file.target?.startsWith("~/") === true &&
        file.content !== undefined &&
        file.content !== ""
      ) {
        candidates.set(file.target.slice(2), file.content);
      }
    }
  }
  await preflight(cwd, [...candidates.keys()]);
  // Without overwrite shadcn keeps existing source, including customized
  // prerequisites. Only check imports the application will actually retain.
  const sources = await Promise.all(
    [...candidates].map(async ([target, published]) => {
      const destination = path.join(cwd, target);
      const local = overwrite ? null : await optionalFile(destination);
      return [destination, local?.toString() ?? published] as const;
    })
  );
  if (!sources.some(([file]) => /\.[cm]?[jt]sx?$/u.test(file))) {
    return;
  }
  // Slot modules imply imports in the generated registration. Check them
  // alongside explicit imports before add writes any files.
  const proposed = new Map(sources);
  const slots = plan.plugins.flatMap((plugin) =>
    installedSlots(cwd, plugin, proposed)
  );
  const { program, host } = pluginProgram(
    cwd,
    proposed,
    slots.map(({ target }) => path.join(cwd, target))
  );
  for (const { file, target, names } of slots) {
    const source = program.getSourceFile(path.join(cwd, target));
    for (const name of names) {
      if (!hasValueExport(program, source, name)) {
        throw new Error(
          `${file} requires ${name} in ${target}. Restore the slot or choose a compatible plugin. No source was installed.`
        );
      }
    }
  }
  const checker = program.getTypeChecker();
  const native = new Set(
    plan.sources
      .filter((id) => /^[a-z][a-z0-9-]*$/u.test(id))
      .map((id) => `@/components/ui/${id}`)
  );
  for (const [file] of sources) {
    const source = program.getSourceFile(file);
    for (const statement of source?.statements ?? []) {
      if (
        ts.isImportDeclaration(statement) ||
        ts.isExportDeclaration(statement)
      ) {
        checkHostBinding(
          cwd,
          checker,
          statement,
          path.relative(cwd, file),
          native
        );
      }
    }
  }
  checkTargetImports(
    cwd,
    plan.resolvedItems,
    program,
    host,
    plan.selection.app?.kind ?? "chat"
  );
};

// Ownership includes the physical file. Even two names in the same plugin
// must never share an inode when the writer replaces just one of them.
const assertUpgradeOwnership = async (
  cwd: string,
  id: string,
  installed: readonly Plan["plugins"][number][],
  replacements: ReadonlySet<string>
) => {
  const identities = new Set(
    await Promise.all(
      [...replacements].map(async (file) => {
        const { dev, ino, nlink } = await lstat(path.join(cwd, file), {
          bigint: true,
        });
        if (nlink > 1n) {
          throw new Error(
            `Cannot upgrade shared source ${file}. Remove its hard links or integrate manually.`
          );
        }
        return `${dev}:${ino}`;
      })
    )
  );
  await Promise.all(
    installed
      .filter((other) => other.id !== id)
      .flatMap((other) =>
        pluginSourceFiles(other).map(async (file) => {
          const { dev, ino } = await stat(path.join(cwd, file), {
            bigint: true,
          });
          if (identities.has(`${dev}:${ino}`)) {
            throw new Error(
              `Cannot upgrade shared source ${file} also owned by ${other.id}. Use add --files-only to integrate manually.`
            );
          }
        })
      )
  );
};

const diffPlugin = async (
  cwd: string,
  descriptor: string,
  previousPaths: ReadonlySet<string>,
  sources: ReadonlyMap<string, string>,
  report: (line: string) => void
) => {
  const receipt = await readReceipt(cwd);
  const baselines = await readSourceBaselines(cwd);
  const changes = new Set<string>();
  const replaced = new Set<string>();
  const conflicts: string[] = [];
  const proposed = new Map<string, string>();
  for (const [target, content] of sources) {
    const destination = path.join(cwd, target);
    proposed.set(destination, content);
    // oxlint-disable-next-line no-await-in-loop -- Report one ordered diff at a time.
    const local = await optionalFile(destination);
    const before = baselines[target];
    const original =
      before === undefined ? undefined : Buffer.from(before, "base64");
    const tracked =
      original !== undefined &&
      previousPaths.has(target) &&
      receipt[target] === hash(original);
    if (
      tracked &&
      original.equals(Buffer.from(content)) &&
      local &&
      target !== descriptor
    ) {
      proposed.set(destination, local.toString());
      if (!local.equals(original)) {
        report(`Keep local edits: ${target}`);
      }
      continue;
    }
    if (
      tracked
        ? local?.equals(original) !== true
        : local !== null || previousPaths.has(target)
    ) {
      conflicts.push(target);
    }

    if (local?.toString() !== content) {
      changes.add(pathKey(target));
      if (local) {
        replaced.add(target);
      }
      report(
        createPatch(
          target,
          tracked ? original.toString() : "",
          content,
          "installed",
          "registry"
        )
      );
    }
  }
  if (conflicts.length) {
    throw new Error(
      `Cannot safely upgrade ${descriptor}. Modified, missing or untracked: ${conflicts.join(", ")}. Use add --files-only to merge manually. No files changed.`
    );
  }
  return { changes, receipt, proposed, replaced };
};

const validateTargets = (
  plugin: Plan["plugins"][number],
  descriptor: string,
  incoming: ReadonlySet<string>,
  files: NonNullable<Plan["items"][number]["files"]>
) => {
  const sources = new Map<string, string>();
  const destinations = new Set<string>();
  for (const file of files) {
    const target = file.target?.slice(2) ?? "";
    if (file.content === undefined || file.content.trim() === "") {
      throw new Error(`Cannot upgrade empty plugin source: ${file.path}.`);
    }
    if (
      file.type !== "registry:file" ||
      file.target !== `~/${target}` ||
      !incoming.has(target) ||
      destinations.has(pathKey(target)) ||
      (!target.startsWith(`chatjs/plugins/${plugin.id}/`) &&
        !target.startsWith("app/") &&
        !target.startsWith("agent/"))
    ) {
      throw new Error(`Unexpected plugin upgrade destination: ${file.path}.`);
    }
    if (
      target === descriptor &&
      !isDeepStrictEqual(
        pluginDefinitionSchema.parse(JSON.parse(file.content)),
        plugin
      )
    ) {
      throw new Error(`${descriptor} disagrees with registry metadata.`);
    }
    destinations.add(pathKey(target));
    sources.set(target, file.content);
  }
  if (sources.size !== incoming.size) {
    throw new Error(`Incomplete registry source for ${plugin.id}.`);
  }
  return sources;
};

// Upgrade one plugin. Shared primitives, other plugins and native dependencies
// belong to their own lifecycle and must never inherit overwrite permission.
export const reviewPluginUpgrade = async (
  cwd: string,
  plan: Plan,
  id: string,
  report: (line: string) => void
) => {
  const plugin = plan.plugins.at(0);
  const root = plan.resolvedItems.at(0);
  if (
    !plugin ||
    plugin.id !== id ||
    !root ||
    plan.plugins.length !== 1 ||
    plan.expected.length ||
    plan.providerChanges.length ||
    !pluginDefinitionSchema.safeParse(root.item.meta?.chatjs).success
  ) {
    throw new Error(
      "Use --upgrade with one installed plugin. Install provider, tool and plugin prerequisites separately."
    );
  }
  const installed = await readInstalledPlugins(cwd);
  const current = installed.find((entry) => entry.id === plugin.id);
  if (!current) {
    throw new Error(
      `${plugin.id} is not installed. Use add without --upgrade first.`
    );
  }
  await assertUiCompatibility(cwd, [plugin]);
  const descriptor = `chatjs/plugins/${plugin.id}/plugin.json`;
  const previous = pluginDefinitionSchema.parse(
    JSON.parse(await readFile(path.join(cwd, descriptor), "utf-8"))
  );
  const previousPaths = new Set([descriptor, ...pluginSourceFiles(previous)]);
  const incoming = new Set([descriptor, ...pluginSourceFiles(plugin)]);
  const files = root.item.files ?? [];
  await preflight(cwd, [...incoming]);
  report(
    `${plugin.id}: ${previous.version ?? "installed"} → ${plugin.version ?? root.sha256.slice(0, 12)} (${root.source})`
  );
  const retired = [
    ...[...previousPaths].filter((file) => !incoming.has(file)),
    ...(previous.databaseSchemas ?? []).filter(
      (file) => plugin.databaseSchemas?.includes(file) !== true
    ),
  ];
  if (retired.length) {
    throw new Error(
      `This release retires ${retired.join(", ")}. Review imports and schemas manually with add --files-only before removing source.`
    );
  }
  const sources = validateTargets(plugin, descriptor, incoming, files);
  const { changes, receipt, proposed, replaced } = await diffPlugin(
    cwd,
    descriptor,
    previousPaths,
    sources,
    report
  );
  await assertUpgradeOwnership(cwd, id, installed, replaced);
  const packages = await checkUpgradeDependencies(cwd, plugin.id, plan.items);
  if (packages.length) {
    report(
      `Keep installed packages. Check publisher requirements: ${packages.join(", ")}`
    );
  }
  const updated = await discoverPluginEntries(cwd, plugin, proposed);
  const registrations = await planPluginRegistrations(
    cwd,
    installed.map((entry) => (entry.id === id ? updated : entry)),
    { proposedFiles: proposed }
  );
  for (const [file, content] of registrations) {
    proposed.set(path.join(cwd, file), content);
  }
  checkPluginTypes(cwd, proposed, (program, host) => {
    checkTargetImports(
      cwd,
      plan.resolvedItems,
      program,
      host,
      plan.selection.app?.kind ?? "chat"
    );
  });
  const item = {
    name: root.item.name,
    type: "registry:item" as const,
    meta: root.item.meta,
    files: files.filter((file) =>
      changes.has(pathKey(file.target?.slice(2) ?? ""))
    ),
  };
  return {
    ...plan,
    reviewedReceipt: receipt,
    // Source receipts do not track edits to other descriptors or hard links.
    // Recheck both under the installation lock after interactive confirmation.
    verifyOwnership: async () => {
      await preflight(cwd, [...incoming]);
      const currentPlugins = await readInstalledPlugins(cwd);
      if (!isDeepStrictEqual(installed, currentPlugins)) {
        throw new Error(
          "Plugin ownership changed since the upgrade preview. Review the release again."
        );
      }
      await Promise.all(
        [...sources.keys()].map(async (file) => {
          if (
            changes.has(pathKey(file)) &&
            !replaced.has(file) &&
            (await optionalFile(path.join(cwd, file))) !== null
          ) {
            throw new Error(
              `${file} appeared since the upgrade preview. Review the release again.`
            );
          }
        })
      );
      await assertUpgradeOwnership(cwd, id, currentPlugins, replaced);
    },
    items: [item],
    resolvedItems: [resolveItemPayload(root.source, item)],
    sources: [root.source],
  };
};
