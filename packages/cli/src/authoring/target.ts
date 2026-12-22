import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  gatewayDefaultsPath,
  gatewayDefaultsSource,
  planGatewayConfiguration,
} from "../helpers/gateway-provider";
import { checkTargetImports } from "./target-imports";
import { warnMissingPluginMounts } from "../utils/plugin-mounts";
import { planInstallation } from "../utils/installation-plan";
import { checkPluginTypes } from "../utils/plugin-upgrade";
import { preflight } from "../utils/preflight";
import { planPluginRegistrations } from "../utils/sync-plugins";
import { renderToolRegistrations } from "../utils/sync-tools";
import { planToolConfig } from "../utils/tool-config";

// Resolve exactly as a positional add would, without writing into the target,
// installing dependencies or evaluating the proposed source.
export const checkTarget = async (
  directory: string,
  output: ReadonlyMap<string, string>,
  item?: string
) => {
  const cwd = path.resolve(directory);
  const items = [...output.keys()].filter((file) => file !== "registry.json");
  const only = items.length === 1 ? items[0] : undefined;
  const file = item === undefined ? only : `${item}.json`;
  const content =
    file !== undefined && items.includes(file) ? output.get(file) : undefined;
  if (file === undefined || content === undefined) {
    throw new Error(
      `Choose one --item for --target from ${items.map((name) => path.parse(name).name).join(", ")}.`
    );
  }
  const temp = await mkdtemp(path.join(tmpdir(), "chatjs-target-"));
  try {
    const source = path.join(temp, path.basename(file));
    await writeFile(source, content);
    const plan = await planInstallation(
      cwd,
      { plugins: [], tools: [] },
      { items: [source], replace: true }
    );
    const proposed = new Map<string, string>();
    for (const resolved of plan.items) {
      for (const entry of resolved.files ?? []) {
        if (
          entry.target === undefined ||
          !entry.target.startsWith("~/") ||
          entry.content === undefined
        ) {
          throw new Error(
            `Cannot check ${entry.path} without an explicit source and target. Install its dependencies in the app first.`
          );
        }
        const target = path.join(cwd, entry.target.slice(2));
        if (proposed.has(target)) {
          throw new Error(`Duplicate target: ${entry.target}`);
        }
        proposed.set(target, entry.content);
      }
    }
    const { selectedGateway, configEdit } = await planGatewayConfiguration(
      cwd,
      plan
    );
    if (selectedGateway) {
      proposed.set(
        path.join(cwd, gatewayDefaultsPath),
        gatewayDefaultsSource(selectedGateway.definition)
      );
    }
    if (configEdit !== undefined) {
      proposed.set(path.join(cwd, "agent.config.ts"), configEdit);
    }
    await preflight(
      cwd,
      [...proposed.keys()].map((target) => path.relative(cwd, target))
    );
    const registrations = await planPluginRegistrations(
      cwd,
      plan.targetPlugins,
      { proposedFiles: proposed }
    );
    for (const [target, text] of registrations) {
      proposed.set(path.join(cwd, target), text);
    }
    if (plan.expected.length) {
      const config = await planToolConfig(cwd, plan.targetTools, proposed);
      for (const [target, text] of renderToolRegistrations(
        plan.targetTools,
        config
      )) {
        proposed.set(path.join(cwd, target), text);
      }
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
    warnMissingPluginMounts(cwd, plan.plugins, plan.selection.app, proposed);
    return path.parse(file).name;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
};
