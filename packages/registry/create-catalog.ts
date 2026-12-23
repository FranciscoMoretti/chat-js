import { hasAppPlugins, supportsDesktop } from "./applications";
import type { Application } from "./define-application";
import {
  databaseProviders,
  hostingTargets,
  resolveInfrastructure,
} from "./infrastructure";
import { z } from "zod";
import { projectChannelIds } from "./project-channels";
import {
  agentConfigurationSchema,
  eveDefaultToolIds,
} from "./agent-configuration";
import { eveCatalogSource, eveRegistriesSchema } from "./eve-catalog";
import {
  authProviders,
  authSelectionSchema,
  registryAddressSchema,
  storageOptionsSchema,
} from "./installation";
import type { InstallationSelection } from "./installation";
import type { GatewayType } from "./src/gateways/metadata";
import type { SupportedStorageId } from "./src/storage/providers";
import type { InstallationCatalogItem } from "./installation-catalog";
import type { CreateIcon } from "./create-icons";

export const createSections = [
  { value: "platforms", label: "Platforms" },
  { value: "appearance", label: "Appearance" },
  { value: "plugins", label: "Plugins" },
  { value: "agent", label: "Agent" },
  { value: "setup", label: "Setup" },
] as const;

type Section = (typeof createSections)[number]["value"];

export const supportsCreateSection = (host: Application, section: Section) => {
  if (section === "platforms") {
    return supportsDesktop(host);
  }
  if (section === "plugins") {
    return hasAppPlugins(host);
  }
  return host.web || section === "agent" || section === "setup";
};

type RegistryKind = NonNullable<InstallationCatalogItem["definition"]>["kind"];

const addresses = z.array(registryAddressSchema);
const jsonObject = z.string().transform((value, context) => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    context.addIssue({ code: "custom", message: "Enter a valid JSON object." });
    return z.NEVER;
  }
});
// Bind a parsed value to its serialized field. A schema for an array cannot
// accidentally be attached to a scalar field (or vice versa).
const bind = <
  K extends keyof InstallationSelection,
  S extends z.ZodType<NonNullable<InstallationSelection[NoInfer<K>]>>,
>(
  target: K,
  schema: S
) => ({ target, schema });

interface FieldMetadata {
  section: Section;
  label: string;
  description: string;
  target?: keyof InstallationSelection;
  source?: RegistryKind;
  add?: "flag" | "argument";
  remove?: string;
  icon?: CreateIcon;
  defaultValue?: string;
  help?: string;
}

type Field = FieldMetadata &
  (
    | { kind: "single"; schema: z.ZodType<string> }
    | { kind: "toggle"; schema: z.ZodType<boolean>; pluginId?: string }
    | {
        kind: "multiple";
        schema: z.ZodType<readonly string[]>;
        choices?: readonly string[] | typeof eveCatalogSource;
      }
    | { kind: "json"; schema: z.ZodType }
  );

// Public keys also name the CLI flags. Registry-backed choices are discovered at runtime.
export const createCatalog = {
  hosting: {
    section: "setup",
    label: "Hosting",
    kind: "single",
    schema: z.enum(hostingTargets),
    description: "Deployment target (vercel or self-hosted).",
  },
  database: {
    section: "setup",
    label: "Database",
    kind: "single",
    schema: z.enum(databaseProviders),
    description: "PostgreSQL provider (postgres, neon, supabase or railway).",
  },
  workflows: {
    section: "setup",
    label: "Workflows",
    kind: "single",
    schema: z.enum(["local", "postgres"]),
    description: "Self-hosted standalone workflow storage (local or postgres).",
  },
  gateway: {
    add: "flag",
    section: "agent",
    label: "Model gateway",
    kind: "single",
    source: "gateway",
    description: "Choose how your app connects to AI models.",
    help: "Choose a model gateway by name, registry URL or local JSON path.",
    defaultValue: "vercel" satisfies GatewayType,
    icon: "cpu",
    ...bind("gateway", registryAddressSchema),
  },
  storageProvider: {
    add: "flag",
    section: "setup",
    label: "File storage",
    kind: "single",
    source: "storage",
    description: "Choose where attachments and generated files will live.",
    help: "Choose a storage provider by name or registry address.",
    defaultValue: "vercel-blob" satisfies SupportedStorageId,
    icon: "database",
    schema: registryAddressSchema,
  },
  storageConfig: {
    add: "flag",
    section: "setup",
    label: "Storage settings",
    kind: "json",
    description:
      "Public storage options as JSON. Set credentials in the environment.",
    schema: jsonObject.pipe(storageOptionsSchema),
  },
  sandboxProvider: {
    add: "flag",
    section: "setup",
    label: "Sandbox",
    kind: "single",
    source: "sandbox",
    description: "Choose an agent sandbox by name or registry address.",
    defaultValue: "default",
    ...bind("sandbox", registryAddressSchema),
  },
  plugin: {
    add: "flag",
    remove: "Remove an installed plugin by ID.",
    section: "plugins",
    label: "Plugins",
    source: "plugin",
    kind: "multiple",
    description: "Install an app plugin by name or registry address.",
    ...bind("plugins", addresses),
  },
  tool: {
    add: "argument",
    section: "agent",
    label: "ChatJS tools",
    source: "tool",
    kind: "multiple",
    description: "Install a ChatJS tool by name or registry address.",
    ...bind("tools", addresses),
  },
  channel: {
    section: "agent",
    label: "Channels",
    kind: "multiple",
    choices: projectChannelIds,
    description:
      "Receive and reply to messages through a native agent channel.",
    ...bind("channels", z.array(z.enum(projectChannelIds))),
  },
  eveItem: {
    section: "agent",
    label: "EVE capabilities",
    choices: eveCatalogSource,
    kind: "multiple",
    description: "Add an EVE item ID, named registry item or HTTPS item URL.",
    ...bind("eve", z.array(eveCatalogSource.parseId)),
  },
  eveRegistries: {
    section: "agent",
    label: "EVE registries",
    kind: "json",
    description:
      "Map custom EVE registry namespaces to HTTPS URL templates as JSON.",
    ...bind("eveRegistries", jsonObject.pipe(eveRegistriesSchema)),
  },
  agentConfig: {
    section: "agent",
    label: "Agent configuration",
    kind: "json",
    description:
      "Configure agent models, default tools, reasoning and limits as JSON.",
    ...bind("agent", jsonObject.pipe(agentConfigurationSchema)),
  },
  disabledDefaultTool: {
    section: "agent",
    label: "Default EVE tools",
    kind: "multiple",
    description: "Disable a default EVE tool by ID.",
    schema: z.array(z.enum(eveDefaultToolIds)),
  },
  imageGenerationTool: {
    section: "agent",
    label: "Image generation",
    kind: "single",
    description: "Select an image generation tool by name or registry address.",
    schema: registryAddressSchema,
  },
  videoGenerationTool: {
    section: "agent",
    label: "Video generation",
    kind: "single",
    description: "Select a video generation tool by name or registry address.",
    schema: registryAddressSchema,
  },
  attachments: {
    section: "plugins",
    label: "Attachment uploads",
    kind: "toggle",
    pluginId: "attachment-uploads",
    description: "Enable attachment uploads.",
    schema: z.boolean(),
  },
  electron: {
    section: "platforms",
    label: "Electron desktop app",
    kind: "toggle",
    add: "flag",
    description: "Include the Electron desktop app.",
    schema: z.boolean(),
  },
  restrictAccess: {
    section: "setup",
    label: "Restrict access",
    kind: "toggle",
    description:
      "Limit access to verified email domains or addresses configured on the server.",
    ...bind("restrictAccess", z.boolean()),
  },
  auth: {
    section: "setup",
    label: "Authentication",
    kind: "multiple",
    choices: authProviders,
    description: "Enable a sign-in provider.",
    ...bind("auth", authSelectionSchema),
  },
  mcp: {
    section: "plugins",
    label: "MCP",
    kind: "toggle",
    pluginId: "mcp",
    description: "Install MCP connectors.",
    schema: z.boolean(),
  },
  projects: {
    section: "plugins",
    label: "Projects",
    kind: "toggle",
    pluginId: "projects",
    description: "Include project pages and instructions.",
    schema: z.boolean(),
  },
} as const satisfies Record<string, Field>;

export type CreateFieldKey = keyof typeof createCatalog;
export const commonStorageIds: readonly SupportedStorageId[] = [
  "memory",
  "fs",
  "vercel-blob",
  "s3",
  "r2",
];
export const isCommonStorage = (id: string): boolean =>
  commonStorageIds.some((provider) => id === provider);

export const createFieldKeys = Object.keys(createCatalog).filter(
  (key): key is CreateFieldKey => Object.hasOwn(createCatalog, key)
);

type FieldKeysMatching<Shape> = {
  [K in CreateFieldKey]: (typeof createCatalog)[K] extends Shape ? K : never;
}[CreateFieldKey];

export const addFieldKeys = createFieldKeys.filter(
  (key): key is FieldKeysMatching<{ add: string }> =>
    "add" in createCatalog[key]
);
export const addFlagKeys = addFieldKeys.filter(
  (key): key is FieldKeysMatching<{ add: "flag" }> =>
    createCatalog[key].add === "flag"
);
export const addProviderKeys = addFlagKeys.filter(
  (
    key
  ): key is FieldKeysMatching<{
    add: "flag";
    source: RegistryKind;
    kind: "single";
  }> => "source" in createCatalog[key] && createCatalog[key].kind === "single"
);

export const removeFlagKeys = createFieldKeys.filter(
  (key): key is FieldKeysMatching<{ remove: string }> =>
    "remove" in createCatalog[key]
);

export const registryChoices = (
  catalog: readonly InstallationCatalogItem[],
  kind: RegistryKind,
  value: "id" | "address" = "id"
) =>
  catalog.flatMap(({ definition, name, title, description, icon, address }) =>
    definition?.kind === kind
      ? [
          {
            value:
              address ?? (value === "id" ? definition.id : `@chatjs/${name}`),
            ...(address !== undefined && {
              source: URL.parse(address)?.hostname,
            }),
            label: title,
            hint: description,
            icon,
          },
        ]
      : []
  );

// Apply starter defaults only to new selections. Imported presets retain their
// explicit choices, including memory storage or an omitted provider.
export const defaultProviders = (
  selection: Pick<InstallationSelection, "app" | "hosting">
) => {
  const plan = resolveInfrastructure(selection);
  return {
    gateway: plan.web ? createCatalog.gateway.defaultValue : undefined,
    sandbox: plan.sandbox
      ? createCatalog.sandboxProvider.defaultValue
      : undefined,
    storage:
      plan.storage === undefined
        ? undefined
        : {
            source: plan.selfHosted
              ? "fs"
              : createCatalog.storageProvider.defaultValue,
            options: {},
          },
  };
};
