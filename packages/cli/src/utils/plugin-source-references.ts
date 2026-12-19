import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { projectImports } from "./project-imports";
import { ignoredSourceDirectories } from "./installation-files";
import { preflight } from "./preflight";

const installationBackup =
  /^chatjs\/(?:removed-plugins|replaced-[^/]+)(?:\/|$)/u;
const sourceExtension = /\.[cm]?[jt]sx?$/u;

/** Keep schema dependencies at their original paths; never rewrite imports. */
export const schemaSourceClosure = async (
  cwd: string,
  roots: readonly string[],
  pluginId: string
): Promise<Set<string>> => {
  for (const file of roots) {
    if (!file.startsWith(`chatjs/plugins/${pluginId}/`)) {
      throw new Error(
        `Database schema must belong to plugin ${pluginId}: ${file}`
      );
    }
  }
  const kept = new Set<string>();
  if (!roots.length) {
    return kept;
  }
  const imports = projectImports(cwd);
  const visit = async (file: string): Promise<void> => {
    if (kept.has(file)) {
      return;
    }
    await preflight(cwd, [file]);
    const source = await readFile(path.join(cwd, file), "utf-8");
    kept.add(file);
    const {
      edges,
      unresolved: [missing],
    } = imports(file, source, `chatjs/plugins/${pluginId}`);
    if (missing !== undefined) {
      throw new Error(
        `Cannot retain schema dependency ${missing} in ${file}. Resolve it before removing ${pluginId}.`
      );
    }
    await Promise.all(
      edges
        .filter(({ to }) => to.startsWith(`chatjs/plugins/${pluginId}/`))
        .map(async ({ to }) => {
          await visit(to);
        })
    );
  };
  await Promise.all(roots.map(visit));
  return kept;
};

/** Find supported static references without changing source. */
export const findSourceReferences = async (
  cwd: string,
  targets: ReadonlySet<string>,
  excluded: ReadonlySet<string> = new Set()
): Promise<{ file: string; target: string }[]> => {
  const references: { file: string; target: string }[] = [];
  if (!targets.size) {
    return references;
  }
  const imports = projectImports(cwd);
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(path.join(cwd, directory), {
      withFileTypes: true,
    })) {
      if (ignoredSourceDirectories.has(entry.name)) {
        continue;
      }
      const file = path.posix.join(directory, entry.name);
      // Forge emits signed bundles with framework symlinks. Its ignored output
      // directory contains no application source. Still reject symlinked roots.
      if (file === "electron/out" && entry.isDirectory()) {
        continue;
      }
      if (excluded.has(file) || installationBackup.test(file)) {
        continue;
      }
      if (entry.isSymbolicLink()) {
        throw new Error(`Cannot check source behind symlink: ${file}`);
      }
      if (entry.isDirectory()) {
        // oxlint-disable-next-line no-await-in-loop -- Bound traversal and stop on the first actionable dangling import.
        await visit(file);
      } else if (sourceExtension.test(file)) {
        // oxlint-disable-next-line no-await-in-loop -- Read one source at a time to bound memory.
        const source = await readFile(path.join(cwd, file), "utf-8");
        for (const { to } of imports(file, source).edges) {
          if (targets.has(to)) {
            references.push({ file, target: to });
          }
        }
      }
    }
  };
  await visit("");
  return references.toSorted(
    (a, b) => a.file.localeCompare(b.file) || a.target.localeCompare(b.target)
  );
};

/** Reject dangling user imports instead of rewriting arbitrary application code. */
export const assertNoRemovedImports = async (
  cwd: string,
  removed: ReadonlySet<string>,
  generated: ReadonlySet<string>
): Promise<void> => {
  const [dangling] = await findSourceReferences(
    cwd,
    removed,
    new Set([...removed, ...generated])
  );
  if (dangling !== undefined) {
    throw new Error(
      `${dangling.file} imports removed source ${dangling.target}. Update this app-owned integration before removing the plugin.`
    );
  }
};
