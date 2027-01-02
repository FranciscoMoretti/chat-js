import { standaloneModel } from "../agent/application.mts";
import { dependencyBatches, installationReasons } from "./installation-graph";
import { nativeToolIssues, toolContributionIssues } from "./tool-contributions";
import type { Application } from "./define-application";
import { pluginSelector } from "./plugin-integrations";
import { pluginRoutes } from "./plugin-entry";
import { resolveInfrastructure } from "./infrastructure";
import {
  storageFields,
  storageOptionIssues,
  normalizeStorageOptions,
} from "./storage-fields";
import {
  hasPersistentStorage,
  supportsMedia,
  supportsNativeProcesses,
} from "./provider-capabilities";
import { isCreateIcon } from "./create-icons";
import type { CreateIcon } from "./create-icons";
import { z } from "zod";
import { resolveProject } from "./project-plan";
import type { RegistryItem } from "shadcn/schema";
import { gatewayDefinitionSchema } from "./src/gateways/definition";
import { sandboxDefinitionSchema } from "./sandbox-definition";
import {
  pluginDefinitionSchema,
  storageDefinitionSchema,
  toolDefinitionSchema,
} from "./metadata";
import {
  pluginSlots,
  validatePluginContributions,
} from "./plugin-contributions";
import { applications, pluginIssue, registryToolIssue } from "./applications";
import { installationSelectionSchema, targetPlugins } from "./installation";
import type { InstallationSelection } from "./installation";

type Definition =
  | ReturnType<typeof pluginDefinitionSchema.parse>
  | ReturnType<typeof toolDefinitionSchema.parse>
  | ReturnType<typeof gatewayDefinitionSchema.parse>
  | ReturnType<typeof sandboxDefinitionSchema.parse>
  | ReturnType<typeof storageDefinitionSchema.parse>;
const parseDefinition = (input: unknown, name: string): Definition => {
  const { kind } = z
    .object({
      kind: z.enum(["plugin", "tool", "gateway", "sandbox", "storage"]),
    })
    .parse(input);
  switch (kind) {
    case "plugin": {
      const plugin = pluginDefinitionSchema.parse(input);
      // Reject invalid scopes while reading metadata, before Create renders an item.
      pluginRoutes(plugin);
      return plugin;
    }
    case "tool": {
      return toolDefinitionSchema.parse(input);
    }
    case "gateway": {
      return gatewayDefinitionSchema.parse(input);
    }
    case "sandbox": {
      return sandboxDefinitionSchema.parse(input);
    }
    case "storage": {
      const definition = storageDefinitionSchema.parse(input);
      return {
        ...definition,
        configFields: [...storageFields(definition, `@chatjs/${name}`)],
      };
    }
    default: {
      throw new Error("Unsupported installation metadata.");
    }
  }
};

export interface InstallationCatalogItem {
  name: string;
  address?: string;
  registryUrl?: string;
  source?: string;
  docs?: string;
  title: string;
  description: string;
  dependencies: string[];
  icon?: CreateIcon;
  definition?: Definition;
}

/** Metadata only: no component imports, source files, credentials or installer effects. */
export const installationCatalogItem = (
  item: Pick<
    RegistryItem,
    "name" | "title" | "description" | "registryDependencies" | "meta"
  >
): InstallationCatalogItem => ({
  ...(isCreateIcon(item.meta?.icon) ? { icon: item.meta.icon } : {}),
  name: item.name,
  title:
    item.title ??
    item.name
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" "),
  description: item.description ?? "",
  dependencies: (item.registryDependencies ?? [])
    .filter((source) => source.startsWith("@chatjs/"))
    .map((source) => source.slice("@chatjs/".length)),
  definition:
    item.meta?.chatjs === undefined
      ? undefined
      : parseDefinition(item.meta.chatjs, item.name),
});

export const installableItems = (items: readonly RegistryItem[]) =>
  items.filter((item) => !pluginSelector(item.meta?.chatjs));

export const installationCatalog = (
  items: readonly RegistryItem[]
): InstallationCatalogItem[] =>
  installableItems(items).map(installationCatalogItem);

export const catalogItemAddress = (item: InstallationCatalogItem): string =>
  item.address ?? item.definition?.id ?? item.name;

const catalogItemKey = (item: InstallationCatalogItem): string =>
  item.address ?? item.name;

export const matchesCatalogItem = (
  item: InstallationCatalogItem,
  source: string
) =>
  item.address === undefined
    ? item.definition?.id === source ||
      item.name === source ||
      `@chatjs/${item.name}` === source ||
      (item.definition?.kind === "plugin" &&
        `@chatjs/${item.definition.id}` === source)
    : item.address === source;

const mediaIssues = (
  definition: Extract<Definition, { kind: "tool" }>,
  gateway: Definition | undefined
): string[] => {
  const issues: string[] = [];
  for (const kind of definition.requiresGateway ?? []) {
    if (gateway?.kind !== "gateway" || !supportsMedia(gateway, kind)) {
      issues.push(
        `${definition.id} requires a gateway with ${kind} generation and a default model.`
      );
    }
  }
  return issues;
};

const providerIssues = (
  definitions: readonly Definition[],
  gateway: Definition | undefined,
  storage: Definition | undefined,
  sandbox: Definition | undefined
): string[] => {
  const issues: string[] = [];
  for (const definition of definitions) {
    if (definition.kind !== "plugin" && definition.kind !== "tool") {
      continue;
    }
    if (definition.requiresStorage && !hasPersistentStorage(storage?.id)) {
      issues.push(`${definition.id} requires persistent storage.`);
    }
    if (definition.kind !== "tool") {
      continue;
    }
    if (
      definition.requiresNativeProcesses &&
      sandbox?.kind === "sandbox" &&
      !supportsNativeProcesses(sandbox.capabilities.runtimes)
    ) {
      issues.push(
        `${definition.id} requires native Python and Node processes. Choose Automatic, Vercel Sandbox or Docker in Agent.`
      );
    }
    // Missing and unknown gateways have their own diagnostics. The CLI checks
    // deferred providers against the fetched item during installation.
    if (gateway) {
      issues.push(...mediaIssues(definition, gateway));
    }
  }
  return issues;
};

const storageIssues = (
  selection: Readonly<InstallationSelection>,
  storage: Definition | undefined
): string[] => {
  const issues: string[] = [];
  if (storage?.kind === "storage") {
    const fields = storageFields(storage, selection.storage?.source ?? "");
    issues.push(
      ...storageOptionIssues(fields, selection.storage?.options ?? {}).map(
        (issue) => `${storage.id}: ${issue}`
      )
    );
    for (const key of Object.keys(selection.storage?.options ?? {})) {
      if (!fields.some((field) => field.key === key)) {
        issues.push(
          `Unsupported public storage option: ${key}. Use environment variables for credentials.`
        );
      }
    }
  }
  return issues;
};

const nativeCapabilityIssues = (
  selection: InstallationSelection,
  catalog: readonly InstallationCatalogItem[],
  definitions: readonly Definition[]
): string[] => {
  const nativeTools = (selection.eve ?? []).flatMap((id) => {
    if (!id.startsWith("@chatjs/")) {
      return [];
    }
    const definition = catalog.find(
      (item) =>
        item.address === undefined && item.name === id.slice("@chatjs/".length)
    )?.definition;
    return definition?.kind === "tool" ? [definition] : [];
  });
  return nativeTools.flatMap((native) => {
    const conflicts = (item: Definition) =>
      item.kind === "tool" &&
      (item.id === native.id ||
        (native.slot !== undefined && item.slot === native.slot));
    if (definitions.some(conflicts)) {
      return [
        `${native.id} is selected through EVE and through application features. Choose one installation for this capability.`,
      ];
    }
    if (nativeTools.some((item) => item !== native && conflicts(item))) {
      return [`Select only one native provider for ${native.slot}.`];
    }
    return [];
  });
};

const gatewayIssues = (selection: InstallationSelection) =>
  selection.gateway === undefined &&
  applications[selection.app?.kind ?? "chat"].web
    ? ["Choose a model gateway."]
    : [];

const requestedSelection = (input: Readonly<InstallationSelection>) => {
  const requested = installationSelectionSchema.parse(input);
  if (!requested.storage && resolveInfrastructure(requested).storage === "fs") {
    requested.storage = { source: "fs", options: {} };
  }
  return requested;
};
const registryConflicts = (capabilities: InstallationCatalogItem[]) => {
  const issues: string[] = [];
  const installedIds = new Map<string, InstallationCatalogItem>();
  for (const item of capabilities) {
    const id = `${item.definition?.kind}:${item.definition?.id}`;
    const previous = installedIds.get(id);
    if (previous !== undefined) {
      issues.push(
        `Choose one registry for ${item.title} (${item.definition?.id}).`
      );
    }
    installedIds.set(id, item);
  }
  return issues;
};

const itemIssue = (host: Application, definition: Definition | undefined) => {
  if (definition?.kind === "plugin") {
    return pluginIssue(host, definition);
  }
  return definition?.kind === "tool" ? registryToolIssue(host) : undefined;
};

const contributionIssues = (
  definitions: Definition[],
  selection: InstallationSelection
) => {
  try {
    validatePluginContributions(
      definitions.filter((item) => item.kind === "plugin"),
      selection
    );
    return [];
  } catch (error) {
    return [
      error instanceof Error ? error.message : "Invalid plugin contributions.",
    ];
  }
};

const inheritedModel = (
  selection: InstallationSelection,
  gateway?: Definition
) => {
  if (selection.app?.kind === "none") {
    return standaloneModel;
  }
  return gateway?.kind === "gateway"
    ? gateway.defaults.defaultModel
    : undefined;
};

export const resolveInstallationSelection = (
  input: Readonly<InstallationSelection>,
  catalog: readonly InstallationCatalogItem[],
  options: { deferProvider?: (address: string) => boolean } = {}
) => {
  const requested = requestedSelection(input);
  const selection = { ...requested };
  const host = applications[requested.app?.kind ?? "chat"];
  const roots: InstallationCatalogItem[] = [];
  const reasons: Record<string, string[]> = {};
  const issues = gatewayIssues(requested);
  const find = (source: string, kind: Definition["kind"]) =>
    catalog.find(
      (item) =>
        item.definition?.kind === kind &&
        (item.definition.kind !== "plugin" ||
          pluginIssue(host, item.definition) === undefined) &&
        matchesCatalogItem(item, source)
    );
  const dependencies = (item: InstallationCatalogItem) => {
    const issue = itemIssue(host, item.definition);
    if (issue !== undefined) {
      issues.push(issue);
    }
    return item.dependencies.flatMap((name) => {
      // A public selector such as @chatjs/search names a concrete app variant.
      const dependency =
        catalog.find((candidate) => catalogItemKey(candidate) === name) ??
        find(name, "plugin");
      if (!dependency) {
        issues.push(`${item.title} requires unavailable item ${name}.`);
        return [];
      }
      const key = catalogItemKey(dependency);
      reasons[key] = [...new Set([...(reasons[key] ?? []), item.title])];
      return [dependency];
    });
  };
  const choose = (source: string | undefined, kind: Definition["kind"]) => {
    if (source === undefined) {
      return null;
    }
    const item = find(source, kind);
    if (item) {
      roots.push(item);
    } else {
      issues.push(`Unknown ${kind}: ${source}.`);
    }
    return item;
  };
  for (const id of requested.plugins) {
    choose(id, "plugin");
  }
  const targetOnly = new Set(
    targetPlugins(requested).map((id) => choose(id, "plugin"))
  );
  for (const id of requested.tools) {
    choose(id, "tool");
  }
  const provider = (address: string | undefined, kind: "gateway" | "sandbox") =>
    address !== undefined && options.deferProvider?.(address) === true
      ? undefined
      : choose(address, kind);
  const gatewayItem = provider(requested.gateway, "gateway");
  const gateway = gatewayItem?.definition;
  const storage = choose(requested.storage?.source, "storage")?.definition;
  const sandboxItem = provider(requested.sandbox, "sandbox");
  const sandbox = sandboxItem?.definition;
  if (gatewayItem) {
    selection.gateway = catalogItemAddress(gatewayItem);
  }
  if (storage?.kind === "storage" && selection.storage) {
    selection.storage = {
      source: storage.id,
      options: normalizeStorageOptions(
        storageFields(storage, selection.storage.source),
        selection.storage.options
      ),
    };
  }
  if (sandboxItem) {
    selection.sandbox = catalogItemAddress(sandboxItem);
  }
  const edges = new Map<string, string[]>();
  const selected = [
    ...dependencyBatches(roots, (item) => {
      const children = dependencies(item);
      edges.set(catalogItemKey(item), children.map(catalogItemKey));
      return children;
    }),
  ].flat();
  const paths = installationReasons(roots.map(catalogItemKey), edges);
  const explanations = selected.map((item) => ({
    source: catalogItemKey(item),
    paths: paths.get(catalogItemKey(item)) ?? [],
    slots:
      item.definition?.kind === "plugin" ? pluginSlots(item.definition) : [],
  }));
  const definitions = selected.flatMap((item) =>
    item.definition ? [item.definition] : []
  );
  const capabilities = selected.filter(
    (item) =>
      item.definition?.kind === "plugin" || item.definition?.kind === "tool"
  );
  issues.push(...registryConflicts(capabilities));
  if (issues.length === 0) {
    issues.push(...contributionIssues(definitions, selection));
  }
  // Persist the user's choices. Target dependencies are derived on every plan.
  selection.plugins = capabilities
    .filter(
      (item) => item.definition?.kind === "plugin" && !targetOnly.has(item)
    )
    .map(catalogItemAddress);
  selection.tools = capabilities
    .filter((item) => item.definition?.kind === "tool")
    .map(catalogItemAddress);
  const plugins = definitions.filter((item) => item.kind === "plugin");
  const project = resolveProject(selection, plugins);
  issues.push(
    ...project.issues,
    ...nativeCapabilityIssues(selection, catalog, definitions),
    ...nativeToolIssues(
      plugins,
      definitions.filter((item) => item.kind === "tool"),
      selection.eve ?? [],
      Object.fromEntries(
        selected.flatMap(({ definition, address, name }) =>
          definition?.kind === "tool"
            ? [[definition.id, address ?? `@chatjs/${name}`]]
            : []
        )
      )
    ),
    ...providerIssues(definitions, gateway, storage, sandbox),
    ...toolContributionIssues(
      definitions.filter((item) => item.kind === "tool")
    ),
    ...storageIssues(selection, storage)
  );
  return {
    requested,
    ...project,
    defaultModel: inheritedModel(selection, gateway),
    reasons,
    explanations,
    issues: [...new Set(issues)],
    exportable: issues.length === 0 ? selection : null,
    items: selected,
  };
};
