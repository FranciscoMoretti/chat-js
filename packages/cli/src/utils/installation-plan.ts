import { validatePluginContributions } from "./plugin-contributions";
import { sandboxIssue } from "../../../registry/infrastructure";
import { resolveProject } from "../../../registry/project-plan";
import {
  pluginIssue,
  pluginHost,
  resolvePluginSource,
} from "../../../registry/applications";
import { installedApp } from "./installed-app";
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

import { itemAddress, readItem } from "#cli/registry/shadcn";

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

import { readInstalledTools, validateToolInstallation } from "./sync-tools";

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

export const planInstallation = async (
  cwd: string,
  input: ReadonlyNative<InstallationSelection>,
  options: PlanOptions = {}
) => {
  if (options.fresh !== true) {
    await assertCurrentInstallationLayout(cwd);
  }
  const app = options.fresh === true ? input.app : await installedApp(cwd);
  const selection = installationSelectionSchema.parse({ ...input, app });
  const { distribution, descriptor: host } = resolveProject(selection);
  const installed = options.fresh === true ? [] : await readInstalledTools(cwd);
  const expected = new Map<string, ToolDefinition>();
  const sources = new Set<string>();
  const items = new Map<string, ReturnType<typeof readItem>>();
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
  const visit = async (source: string, kind?: string): Promise<void> => {
    const pending = items.get(source) ?? readItem(source, cwd);
    items.set(source, pending);
    const item = await pending;
    const metadata: unknown = item.meta?.chatjs;
    validateRequestedKind(source, kind, registryMetadataKind(metadata));
    if (sources.has(source)) {
      return;
    }
    sources.add(source);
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
          return;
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
        if (!pluginHost(host).conversation) {
          throw new Error(
            `${host.label} requires native EVE tools. Use --eve-item.`
          );
        }
        const previous = expected.get(definition.id);
        if (
          previous &&
          JSON.stringify(previous) !== JSON.stringify(definition)
        ) {
          throw new Error(
            `Conflicting requested descriptors for ${definition.id}.`
          );
        }
        expected.set(definition.id, definition);
        break;
      }
      case "gateway": {
        gateway = gatewayDefinitionSchema.parse(metadata);
        selectProvider(gateway);
        break;
      }
      case "sandbox": {
        const issue = sandboxIssue(app ?? { kind: "chat" });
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
    await Promise.all(
      (item.registryDependencies ?? []).map(
        async (dependency): Promise<void> => {
          await visit(dependency);
        }
      )
    );
  };
  // Resolve public choices once. Registry dependencies specify exact item addresses.
  const rootItem = (source: string) =>
    resolvePluginSource(host, itemAddress(source, "tool"));
  await Promise.all([
    ...(options.items ?? []).map(async (source) => {
      await visit(rootItem(source));
    }),
    ...distribution.tools.map(async (source): Promise<void> => {
      await visit(
        rootItem(source),
        options.requireToolKind === true ? "tool" : undefined
      );
    }),
    ...distribution.plugins.map(async (source): Promise<void> => {
      await visit(rootItem(source), "plugin");
    }),
    ...(typeof selection.gateway === "string" && selection.gateway !== ""
      ? [visit(itemAddress(selection.gateway, "gateway"), "gateway")]
      : []),
    ...(selection.sandbox === undefined
      ? []
      : [visit(itemAddress(selection.sandbox, "sandbox"), "sandbox")]),
  ]);
  if (selection.storage) {
    await visit(itemAddress(selection.storage.source, "storage"), "storage");
  }
  const picker = pluginHost(host).defaults.find(isPickerPlugin);
  if (
    options.useDefaultModelPicker === true &&
    picker !== undefined &&
    host.modelPicker &&
    ![...plugins.values()].some((plugin) =>
      hasPluginEntry(plugin, "conversation/turn-models.ts")
    )
  ) {
    await visit(rootItem(picker), "plugin");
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
  validatePluginContributions(targetPlugins);
  await validateProviderRequirements(cwd, {
    plugins: targetPlugins,
    gateway,
    storage: providers.get("storage"),
    sandboxRuntimes: sandbox?.capabilities.runtimes,
    tools: targetTools,
  });
  const plan = {
    targetPlugins,
    targetTools,
    environmentVariables: [
      ...targetTools.flatMap(
        (tool: ReadonlyNative<ToolDefinition>) => tool.envRequirements
      ),
      ...targetPlugins.flatMap(
        (plugin: ReadonlyNative<PluginDefinition>) =>
          plugin.envRequirements ?? []
      ),
    ].flatMap(
      (
        requirement: ReadonlyNative<ToolDefinition["envRequirements"][number]>
      ) => requirement.options.flat()
    ),
    expected: [...expected.values()],
    plugins: [...plugins.values()],
    items: await Promise.all(items.values()),
    providerChanges,
    replacements,
    selection,
    sources: [...items.keys()],
    resolvedItems: await Promise.all(
      [...items].map(async ([source, item]) =>
        resolveItemPayload(source, await item)
      )
    ),
  };
  return plan;
};
