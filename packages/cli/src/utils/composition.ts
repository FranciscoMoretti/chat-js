import { planEnvironment } from "./environment-example";
import path from "node:path";
import ts from "typescript";
import {
  supportsDesktop,
  applications,
  webApplicationIds,
} from "../../../registry/applications";
import type {
  ApplicationId,
  WebApplicationId,
} from "../../../registry/applications";
import { electronPlugin } from "../../../registry/installation";
import type { PluginDefinition } from "../../../registry/metadata";
import { pluginEntryExports } from "../../../registry/plugin-entry";
import { diagnostics, hasValueExport } from "../../../registry/scripts/entries";
import { electronInstalled } from "./electron-target";
import { optionalFile } from "./installation-files";
import { installedSlots, readInstalledPlugins } from "./installed-plugins";
import { inspectPluginMounts, mountWarnings } from "./plugin-mounts";
import { preflight } from "./preflight";
import { projectConfig } from "./project-imports";
import { planPluginRegistrations } from "./sync-plugins";
import {
  checkNativeTools,
  planToolRegistrations,
  readInstalledTools,
} from "./sync-tools";
import { assertUiCompatibility } from "./ui-compatibility";

export const planSync = async (cwd: string, app: WebApplicationId) => {
  const plugins = await readInstalledPlugins(cwd);
  const tools = await readInstalledTools(cwd);
  await checkNativeTools(cwd, plugins, tools);
  await assertUiCompatibility(cwd, [...plugins, ...tools]);
  const files = await planPluginRegistrations(cwd, plugins, { app });
  for (const [file, content] of await planToolRegistrations(cwd, tools)) {
    files.set(file, content);
  }
  const example = await planEnvironment(cwd, plugins, tools);
  if (example !== null) {
    files.set(".env.example", example);
  }
  return { files, plugins };
};

// Resolve local and package re-exports through TypeScript without executing them.
const checkPluginEntries = (
  cwd: string,
  plugins: readonly PluginDefinition[]
) => {
  const routes = plugins.flatMap((plugin) => {
    const root = `chatjs/plugins/${plugin.id}/`;
    const slots = installedSlots(cwd, plugin).flatMap(
      ({ file, target, names }) => [
        { id: plugin.id, file, names },
        { id: plugin.id, file: target, names },
      ]
    );
    return [
      ...slots,
      ...pluginEntryExports(plugin).map((route) => ({
        id: plugin.id,
        file: root + route.file,
        names: route.exports,
      })),
    ];
  });
  if (!routes.length) {
    return;
  }
  const options = {
    ...projectConfig(cwd).options,
    noEmit: true,
    noLib: true,
    noResolve: false,
    types: [],
    allowJs: true,
    maxNodeModuleJsDepth: 1,
  };
  const program = ts.createProgram(
    routes.map(({ file }) => path.join(cwd, file)),
    options
  );
  for (const { file, names, id } of routes) {
    const source = program.getSourceFile(path.join(cwd, file));
    if (source) {
      diagnostics(program.getSyntacticDiagnostics(source));
    }
    for (const name of names) {
      if (!hasValueExport(program, source, name)) {
        throw new Error(
          `${id}: restore the runtime export ${name} in ${file} before syncing.`
        );
      }
    }
  }
};

interface Drift {
  path: string;
  state: "missing" | "stale";
}
const registrationDrift = async (
  cwd: string,
  files: ReadonlyMap<string, string>
) => {
  await preflight(cwd, [...files.keys()]);
  const differences = await Promise.all(
    [...files].map(async ([file, expected]): Promise<Drift | null> => {
      const content = await optionalFile(path.join(cwd, file));
      if (content?.equals(Buffer.from(expected)) === true) {
        return null;
      }
      return { path: file, state: content ? "stale" : "missing" };
    })
  );
  return differences.filter((item) => item !== null);
};

export const inspectComposition = async (cwd: string, app: ApplicationId) => {
  const web = webApplicationIds.find((id) => app === id);
  const targets: { id: string; requires: string[] }[] = [];
  const issues: string[] = [];
  let drift: Drift[] = [];
  let mounts: ReturnType<typeof inspectPluginMounts> = [];
  if (web) {
    targets.push({ id: "web", requires: [] });
    try {
      if (
        supportsDesktop(applications[web]) &&
        (await electronInstalled(cwd))
      ) {
        targets.push({ id: "electron", requires: [electronPlugin] });
      }
      const { files, plugins } = await planSync(cwd, web);
      mounts = inspectPluginMounts(cwd, plugins, { kind: web });
      drift = await registrationDrift(cwd, files);
      checkPluginEntries(cwd, plugins);
    } catch (error) {
      issues.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { app, targets, mounts, drift, issues };
};

export const compositionMessages = (
  report: Awaited<ReturnType<typeof inspectComposition>>
) => {
  const messages = [...report.issues];
  if (report.drift.length) {
    messages.push(
      ...report.drift.map((file) => `${file.state}: ${file.path}`),
      "Review the changes and run chat-js sync to regenerate registrations."
    );
  }
  return { warnings: mountWarnings(report.mounts), errors: messages };
};
