import { installationReasons } from "../../../registry/installation-graph";
import { environmentVariables } from "./environment-example";
import type { RegistryItem } from "shadcn/schema";
import { validatePluginContributions } from "../../../registry/plugin-contributions";
import { sandboxIssue } from "../../../registry/infrastructure";
import { resolveProject } from "../../../registry/project-plan";
import {
  pluginIssue,
  defaultPlugins,
  registryToolIssue,
} from "../../../registry/applications";
import { installedProject } from "./installed-app";
import { hasPluginEntry } from "../../../registry/plugin-entry";
import { resolveItemPayload } from "#cli/registry/resolved-items";
import { assertCurrentInstallationLayout } from "./installation-layout";
import {
  discoverPluginEntries,
  readInstalledPlugins,
} from "./installed-plugins";
import { sandboxDefinitionSchema } from "../../../registry/sandbox-definition";
import type {
  PluginDefinition,
  ToolDefinition,
} from "../../../registry/metadata";

import type { GatewayDefinition } from "../../../registry/src/gateways/definition";

import { gatewayDefinitionSchema } from "../../../registry/src/gateways/definition";

import { readAppItems } from "#cli/registry/app-item";
import { itemAddress } from "#cli/registry/shadcn";

import type { InstallationSelection } from "../../../registry/installation";
import {
  installationSelectionSchema,
  isPickerPlugin,
} from "../../../registry/installation";

import {
  pluginDefinitionSchema,
  storageDefinitionSchema,
  toolDefinitionSchema,
} from "../../../registry/metadata";
import {
  registryMetadataKind,
  validateProviderRequirements,
  validateRequestedKind,
} from "./installation-requirements";
import { readProviderId } from "./provider-config";

import {
  checkNativeTools,
  readInstalledTools,
  validateToolInstallation,
} from "./sync-tools";

type ReadonlyNative<Value> = Value extends (
  ...args: readonly never[]
) => unknown
  ? Value
  : Value extends object
    ? { readonly [Key in keyof Value]: ReadonlyNative<Value[Key]> }
    : Value;

interface PlanOptions {
  readonly fresh?: boolean;
  /** Positional add arguments can resolve to providers, plugins or tools. */
  readonly items?: readonly string[];
  readonly replace?: boolean;
  readonly upgrade?: string;
  readonly requireToolKind?: boolean;
  readonly useDefaultModelPicker?: boolean;
}

const resolveTarget = async (
  cwd: string,
  input: ReadonlyNative<InstallationSelection>,
  options: PlanOptions = {}
) => {
  if (options.fresh !== true) {
    await assertCurrentInstallationLayout(cwd);
  }
  const project = options.fresh === true ? input : await installedProject(cwd);
  const selection = installationSelectionSchema.parse({ ...input, ...project });
  const { distribution, descriptor: host, issues } = resolveProject(selection);
  if (issues.length) {
    throw new Error(issues.join("\n"));
  }
  return { selection, distribution, host };
};

export const planInstallation = async (
  cwd: string,
  input: ReadonlyNative<InstallationSelection>,
  options: PlanOptions = {}
) => {
  const { selection, distribution, host } = await resolveTarget(
    cwd,
    input,
    options
  );
  const installed = options.fresh === true ? [] : await readInstalledTools(cwd);
  const expected = new Map<string, ToolDefinition>();
  const toolSources = new Map<string, string>();

  const plugins = new Map<string, PluginDefinition>();
  const prerequisites = new Map<string, string>();
  const providers = new Map<string, string>();
  let gateway: GatewayDefinition | undefined;
  let sandbox: ReturnType<typeof sandboxDefinitionSchema.parse> | undefined;
  const selectProvider = (definition: {
    readonly kind: string;
    readonly id: string;
  }): void => {
    const previous = providers.get(definition.kind);
    if (
      typeof previous === "string" &&
      previous !== "" &&
      previous !== definition.id
    ) {
      throw new Error(
        `Only one ${definition.kind} provider can be installed: ${previous}, ${definition.id}.`
      );
    }
    providers.set(definition.kind, definition.id);
  };
  const roots = [
    ...(options.items ?? []).map((source) => ({
      source: itemAddress(source, "tool"),
      kind: undefined,
    })),
    ...distribution.tools.map((source) => ({
      source: itemAddress(source, "tool"),
      kind: options.requireToolKind === true ? "tool" : undefined,
    })),
    ...distribution.plugins.map((source) => ({
      source: itemAddress(source, "tool"),
      kind: "plugin",
    })),
  ];
  if (selection.gateway !== undefined) {
    roots.push({
      source: itemAddress(selection.gateway, "gateway"),
      kind: "gateway",
    });
  }
  if (selection.sandbox !== undefined) {
    roots.push({
      source: itemAddress(selection.sandbox, "sandbox"),
      kind: "sandbox",
    });
  }
  if (selection.storage) {
    roots.push({
      source: itemAddress(selection.storage.source, "storage"),
      kind: "storage",
    });
  }
  const inspect = (source: string, item: RegistryItem) => {
    const metadata: unknown = item.meta?.chatjs;
    for (const root of roots) {
      if (root.source === source) {
        validateRequestedKind(
          source,
          root.kind,
          registryMetadataKind(metadata)
        );
      }
    }
    switch (registryMetadataKind(metadata)) {
      case "plugin": {
        const definition = pluginDefinitionSchema.parse(metadata);
        // An upgrade changes only the chosen plugin. Use the installed
        // prerequisite and its own dependencies, not a newer release's graph.
        if (
          options.upgrade !== undefined &&
          definition.id !== options.upgrade
        ) {
          prerequisites.set(source, definition.id);
          return false;
        }
        const issue = pluginIssue(host, definition);
        if (issue !== undefined) {
          throw new Error(issue);
        }
        const previous = plugins.get(definition.id);
        if (
          previous &&
          JSON.stringify(previous) !== JSON.stringify(definition)
        ) {
          throw new Error(
            `Conflicting requested descriptors for ${definition.id}.`
          );
        }
        plugins.set(definition.id, definition);
        break;
      }
      case "tool": {
        const definition = toolDefinitionSchema.parse(metadata);
        const issue = registryToolIssue(host);
        if (issue !== undefined) {
          throw new Error(issue);
        }
        const previous = expected.get(definition.id);
        if (
          previous &&
          (source !== toolSources.get(definition.id) ||
            JSON.stringify(previous) !== JSON.stringify(definition))
        ) {
          throw new Error(
            `Conflicting requested descriptors for ${definition.id}.`
          );
        }
        toolSources.set(definition.id, source);
        expected.set(definition.id, definition);
        break;
      }
      case "gateway": {
        gateway = gatewayDefinitionSchema.parse(metadata);
        selectProvider(gateway);
        break;
      }
      case "sandbox": {
        const issue = sandboxIssue(selection.app ?? { kind: "chat" });
        if (issue !== undefined) {
          throw new Error(issue);
        }
        sandbox = sandboxDefinitionSchema.parse(metadata);
        selectProvider(sandbox);
        break;
      }
      case "storage": {
        selectProvider(storageDefinitionSchema.parse(metadata));
        break;
      }
      default: {
        break;
      }
    }
    return true;
  };
  const items = await readAppItems(
    roots.map((root) => root.source),
    cwd,
    { app: host, inspect }
  );
  const picker = defaultPlugins(host).find(isPickerPlugin);
  if (
    options.useDefaultModelPicker === true &&
    picker !== undefined &&
    host.modelPicker &&
    ![...plugins.values()].some((plugin) =>
      hasPluginEntry(plugin, "conversation/turn-models.ts")
    )
  ) {
    const source = itemAddress(picker, "tool");
    roots.push({ source, kind: "plugin" });
    await readAppItems([source], cwd, { app: host, items, inspect });
    validateRequestedKind(
      source,
      "plugin",
      registryMetadataKind(items.get(source)?.meta?.chatjs)
    );
    selection.plugins.push(picker);
  }
  const providerChanges = await Promise.all(
    [...providers].map(async ([kind, next]: readonly [string, string]) => {
      if (kind !== "gateway" && kind !== "storage" && kind !== "sandbox") {
        throw new Error("Invalid exclusive provider kind.");
      }
      const previous =
        options.fresh === true ? undefined : await readProviderId(cwd, kind);
      if (
        typeof previous === "string" &&
        previous !== "" &&
        previous !== next &&
        !(options.replace === true)
      ) {
        throw new Error(
          `Replace ${kind} provider ${previous} with ${next} explicitly using --replace.`
        );
      }
      return { kind, next, previous };
    })
  );
  const replacements = installed.flatMap(
    (previous: ReadonlyNative<ToolDefinition>) => {
      const next = [...expected.values()].find(
        (item: ReadonlyNative<ToolDefinition>) =>
          item.id !== previous.id &&
          typeof item.slot === "string" &&
          item.slot === previous.slot
      );
      if (!next) {
        return [];
      }
      if (!(options.fresh === true) && !(options.replace === true)) {
        throw new Error(
          `Only one ${previous.slot} provider can be installed. Replace ${previous.id} with ${next.id} explicitly using --replace.`
        );
      }
      return [{ next, previous }];
    }
  );
  const targetTools = [
    ...new Map([
      ...installed
        .filter(
          (item: ReadonlyNative<ToolDefinition>): boolean =>
            !replacements.some(
              ({
                previous,
              }: ReadonlyNative<{
                previous: ReadonlyNative<ToolDefinition>;
              }>): boolean => previous.id === item.id
            )
        )
        .map(
          (item: ReadonlyNative<ToolDefinition>) => [item.id, item] as const
        ),
      ...expected.entries(),
    ]).values(),
  ];
  validateToolInstallation(targetTools);
  const installedPlugins =
    options.fresh === true
      ? []
      : await readInstalledPlugins(cwd, new Set(plugins.keys()));
  for (const [source, id] of prerequisites) {
    if (!installedPlugins.some((plugin) => plugin.id === id)) {
      throw new Error(
        `Install plugin ${id} before upgrading ${options.upgrade}.`
      );
    }
    items.delete(source);
  }
  const requested = [...plugins.values()];
  const targetPlugins = [
    ...installedPlugins,
    ...(options.fresh === true
      ? requested
      : await Promise.all(
          requested.map(
            async (plugin) => await discoverPluginEntries(cwd, plugin)
          )
        )),
  ];
  validatePluginContributions(targetPlugins, selection);
  await checkNativeTools(cwd, targetPlugins, targetTools, {
    fresh: options.fresh,
    toolSources: Object.fromEntries(toolSources),
    selection,
  });
  await validateProviderRequirements(cwd, {
    plugins: targetPlugins,
    gateway,
    storage: providers.get("storage"),
    sandboxRuntimes: sandbox?.capabilities.runtimes,
    tools: targetTools,
  });
  const reasons = installationReasons(
    roots.map((root) => root.source),
    new Map(
      [...items].map(([source, item]) => [
        source,
        prerequisites.has(source) ? [] : (item.registryDependencies ?? []),
      ])
    )
  );
  const plan = {
    explanations: [...items.keys()].map((source) => ({
      source,
      paths: reasons.get(source) ?? [],
    })),
    targetPlugins,
    toolSources: Object.fromEntries(toolSources),
    targetTools,
    environmentVariables: environmentVariables([
      ...targetTools,
      ...targetPlugins,
    ]),
    expected: [...expected.values()],
    plugins: [...plugins.values()],
    items: [...items.values()],
    providerChanges,
    replacements,
    selection,
    sources: [...items.keys()],
    resolvedItems: [...items].map(([source, item]) =>
      resolveItemPayload(source, item)
    ),
  };
  return plan;
};
