import {
  hasPluginEntry,
  pluginSupportsApp,
} from "../../../registry/plugin-entry";
import { readInstalledApp } from "./installed-app";
import { resolveItemPayload } from "#cli/registry/resolved-items";
import { assertCurrentInstallationLayout } from "./installation-layout";
import { readInstalledPlugins } from "./installed-plugins";
import { sandboxDefinitionSchema } from "../../../registry/sandbox-definition";
import type {
  PluginDefinition,
  ToolDefinition,
} from "../../../registry/metadata";

import type { GatewayDefinition } from "../../../registry/src/gateways/definition";

import { gatewayDefinitionSchema } from "../../../registry/src/gateways/definition";

import { itemAddress, readItem } from "#cli/registry/shadcn";

import type { InstallationSelection } from "../../../registry/installation";
import { installationSelectionSchema } from "../../../registry/installation";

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

const EMPTY_DEPENDENCY_COUNT = 0;

interface PlanOptions {
  readonly fresh?: boolean;
  readonly replace?: boolean;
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
  const selection = installationSelectionSchema.parse(input);
  const { kind: app, hasArtifactViewers } =
    options.fresh === true
      ? { kind: selection.app?.kind ?? "chat", hasArtifactViewers: true }
      : await readInstalledApp(cwd);
  const installed = options.fresh === true ? [] : await readInstalledTools(cwd);
  const expected = new Map<string, ToolDefinition>();
  const sources = new Set<string>();
  const items = new Map<string, ReturnType<typeof readItem>>();
  const plugins = new Map<string, PluginDefinition>();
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
        if (!pluginSupportsApp(definition, app)) {
          throw new Error(
            `${definition.id} is unavailable for the ${app} app.`
          );
        }
        if (
          !hasArtifactViewers &&
          hasPluginEntry(definition, "artifact-ui.ts")
        ) {
          throw new Error(
            `${definition.id} requires a Board starter with the artifact viewer slot.`
          );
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
        if (app === "board") {
          throw new Error(
            `Install ${definition.id} as a portable EVE capability in the Factory worker.`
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
  await Promise.all([
    ...selection.tools.map(async (source): Promise<void> => {
      await visit(
        itemAddress(source, "tool"),
        options.requireToolKind === true ? "tool" : undefined
      );
    }),
    ...selection.plugins.map(async (source): Promise<void> => {
      await visit(itemAddress(source, "tool"), "plugin");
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
  if (
    options.useDefaultModelPicker === true &&
    ![...plugins.values()].some((plugin) =>
      hasPluginEntry(plugin, "turn-models.ts")
    )
  ) {
    await visit(itemAddress("model-picker", "tool"), "plugin");
    selection.plugins.push("model-picker");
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
  const target = () => [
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
  validateToolInstallation(target());
  const installedPlugins =
    options.fresh === true
      ? []
      : await readInstalledPlugins(cwd, new Set(plugins.keys()));
  const targetPlugins = new Map([
    ...installedPlugins
      .flat()
      .map(
        (plugin: ReadonlyNative<PluginDefinition>) =>
          [plugin.id, plugin] as const
      ),
    ...plugins.entries(),
  ]);
  const pluginIds = new Set(targetPlugins.keys());
  for (const plugin of targetPlugins.values()) {
    const missing =
      plugin.requiresPlugins?.filter((id): boolean => !pluginIds.has(id)) ?? [];
    if (missing.length > EMPTY_DEPENDENCY_COUNT) {
      throw new Error(
        `${plugin.id} requires installed plugins: ${missing.join(", ")}`
      );
    }
  }
  await validateProviderRequirements(cwd, {
    plugins: [...targetPlugins.values()],
    gateway,
    storage: providers.get("storage"),
    sandboxRuntimes: sandbox?.capabilities.runtimes,
    tools: target(),
  });
  const plan = {
    environmentVariables: [
      ...target().flatMap(
        (tool: ReadonlyNative<ToolDefinition>) => tool.envRequirements
      ),
      ...[...targetPlugins.values()].flatMap(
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
