import type { Application } from "./define-application";
import {
  hostingSchema,
  resolveInfrastructure,
  sandboxIssue,
} from "./infrastructure";
import { z } from "zod";
import { projectChannelIds } from "./project-channels";
import {
  supportsDesktop,
  appSelectionSchema,
  applications,
  approvalIssue,
  requestedPluginIssue,
  pluginItemFor,
  registryToolIssue,
} from "./applications";
import { capabilityPolicy } from "./agent-capabilities";
import { eveItemIdSchema, eveRegistriesSchema } from "./eve-catalog";
import { registryItemTemplate, registrySourcesSchema } from "./registry-source";
import { agentConfigurationSchema } from "./agent-configuration";

export const authProviders = ["google", "github", "vercel"] as const;
export const authSelectionSchema = z
  .array(z.enum(authProviders))
  .min(1)
  .transform((providers) => [...new Set(providers)]);
export const defaultAuthProviders = [
  "github",
] satisfies (typeof authProviders)[number][];
export const authProviderLabels = {
  google: "Google OAuth",
  github: "GitHub OAuth",
  vercel: "Vercel OAuth",
} satisfies Record<(typeof authProviders)[number], string>;
export const authProviderEnv = {
  google: ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"],
  github: ["AUTH_GITHUB_ID", "AUTH_GITHUB_SECRET"],
  vercel: ["VERCEL_APP_CLIENT_ID", "VERCEL_APP_CLIENT_SECRET"],
} as const satisfies Record<(typeof authProviders)[number], readonly string[]>;

const NONEMPTY_ADDRESS_LENGTH = 1;
export const registryAddressSchema = z
  .string()
  .trim()
  .min(NONEMPTY_ADDRESS_LENGTH);
export const storageOptionsSchema = z.record(z.string(), z.unknown(), {
  error: "Enter a valid JSON object.",
});
const storageSelectionSchema = z.strictObject({
  options: storageOptionsSchema.default({}),
  source: registryAddressSchema,
});

const pickerOptions = [
  { value: "none", label: "No picker", description: "Use the default model." },
  {
    value: "single",
    plugin: "model-picker",
    label: "Single model",
    description: "Choose one model per turn.",
  },
  {
    value: "parallel",
    plugin: "parallel-responses",
    label: "Parallel Responses",
    description: "Compare replies and pick a branch.",
  },
] as const;

// A starter can configure model IDs without supporting Chat's composer plugins.
export const pickerOptionsFor = (app: Application) => {
  const options = pickerOptions.filter(
    (option) =>
      !("plugin" in option) || pluginItemFor(app, option.plugin) !== undefined
  );
  return app.modelPicker && options.length > 1 ? options : [];
};

const pickerPluginIds = new Set<string>(
  pickerOptions.flatMap((option) => ("plugin" in option ? [option.plugin] : []))
);
const localPluginId = (id: string) => id.replace(/^@chatjs\//u, "");
export const isPickerPlugin = (id: string) =>
  pickerPluginIds.has(localPluginId(id));

export const maxEveItems = 200;
/** Creation and demo sync use the same registry addresses. */
const projectSelectionSchema = z
  .strictObject({
    app: appSelectionSchema.optional(),
    // Web is intrinsic to a web starter. Targets select additional clients.
    targets: z.array(z.literal("electron")).max(1).optional(),
    hosting: hostingSchema.optional(),
    agent: agentConfigurationSchema.optional(),
    channels: z.array(z.enum(projectChannelIds)).optional(),
    eveRegistries: eveRegistriesSchema.optional(),
    registrySources: registrySourcesSchema.optional(),
    eve: z
      .array(eveItemIdSchema)
      .max(maxEveItems)
      .transform((items) => [...new Set(items)])
      .optional(),
    auth: authSelectionSchema.optional(),
    restrictAccess: z.boolean().optional(),
    plugins: z.array(registryAddressSchema).default([]),
    gateway: registryAddressSchema.optional(),
    storage: storageSelectionSchema.optional(),
    sandbox: registryAddressSchema.optional(),
    tools: z.array(registryAddressSchema).default([]),
  })
  .superRefine((selection, context) => {
    for (const message of resolveInfrastructure(selection).issues) {
      context.addIssue({ code: "custom", path: ["hosting"], message });
    }
    const app = selection.app?.kind ?? "chat";
    const host = applications[app];
    if (
      selection.targets?.includes("electron") === true &&
      !supportsDesktop(host)
    ) {
      context.addIssue({
        code: "custom",
        path: ["targets"],
        message:
          "This application does not support the Electron desktop companion.",
      });
    }
    if (host.web) {
      const issue =
        selection.sandbox !== undefined && selection.app
          ? sandboxIssue(selection.app)
          : undefined;
      if (issue !== undefined) {
        context.addIssue({ code: "custom", path: ["sandbox"], message: issue });
      }
      for (const [index, source] of selection.plugins.entries()) {
        const message = requestedPluginIssue(host, source);
        if (message !== undefined) {
          context.addIssue({
            code: "custom",
            path: ["plugins", index],
            message,
          });
        }
      }
      const toolIssue = registryToolIssue(host);
      if (selection.tools.length && toolIssue !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["tools"],
          message: toolIssue,
        });
      }
    }
  })
  .superRefine((selection, context) => {
    const app = selection.app?.kind ?? "chat";
    const policy = capabilityPolicy(app);
    // Preserve manual integrations in imported drafts so the user can remove
    // them. The installation plan still rejects unresolved items.
    for (const [index, id] of (selection.eve ?? []).entries()) {
      const capability = policy.classify(id);
      const { kind } = capability;
      const issue =
        capability.issue ??
        policy.dependencyIssue(id, selection.eve ?? [], selection.channels);
      if (kind === "manual" || issue === undefined) {
        continue;
      }
      context.addIssue({
        code: "custom",
        path: ["eve", index],
        message: `${id}: ${issue}`,
      });
    }
    if (selection.agent === undefined) {
      return;
    }
    const message = approvalIssue(
      selection.app?.kind ?? "chat",
      selection.agent
    );
    if (message !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["agent", "approval"],
        message,
      });
    }
    for (const [index, tool] of (
      selection.agent.disabledDefaultTools ?? []
    ).entries()) {
      if (!policy.selectable.includes(tool)) {
        context.addIssue({
          code: "custom",
          path: ["agent", "disabledDefaultTools", index],
          message: `${tool} is not a selectable default tool in ${applications[app].label}.`,
        });
      }
    }
  })
  .superRefine((selection, context) => {
    if (
      !applications[selection.app?.kind ?? "chat"].web &&
      (selection.gateway !== undefined ||
        selection.storage ||
        selection.sandbox !== undefined ||
        selection.auth ||
        selection.restrictAccess === true ||
        selection.plugins.length ||
        selection.tools.length)
    ) {
      context.addIssue({
        code: "custom",
        path: ["app"],
        message:
          "A project without a UI accepts agent configuration, channels and native EVE items. Choose Chat or Board to install app providers or plugins.",
      });
    }
  })
  .superRefine((selection, context) => {
    if (
      new Set(selection.plugins.filter(isPickerPlugin).map(localPluginId))
        .size > 1
    ) {
      context.addIssue({
        code: "custom",
        path: ["plugins"],
        message: "Choose one model picker: model-picker or parallel-responses.",
      });
    }
    for (const [index, source] of (selection.registrySources ?? []).entries()) {
      const { namespace } = source;
      const template =
        namespace === undefined
          ? undefined
          : selection.eveRegistries?.[namespace];
      if (template !== undefined && template !== registryItemTemplate(source)) {
        context.addIssue({
          code: "custom",
          path: ["registrySources", index, "itemTemplate"],
          message: `Use the same item template for ${namespace} throughout the preset.`,
        });
      }
    }
    const disabledDefaults = new Set<string>(
      selection.agent?.disabledDefaultTools
    );
    for (const [index, id] of (selection.eve ?? []).entries()) {
      if (disabledDefaults.has(id)) {
        context.addIssue({
          code: "custom",
          path: ["eve", index],
          message: `Remove the disable override before installing ${id}.`,
        });
      }
      const namespace = id.startsWith("@") ? id.split("/")[0] : undefined;
      if (
        namespace !== undefined &&
        !["@skills", "@chatjs"].includes(namespace) &&
        selection.eveRegistries?.[namespace] === undefined
      ) {
        context.addIssue({
          code: "custom",
          path: ["eve", index],
          message: `Configure ${namespace} before selecting its items.`,
        });
      }
    }
  });

export const selectionFields = projectSelectionSchema.shape;

const installationSelectionSchema = projectSelectionSchema.transform(
  (selection) => {
    const channels = new Set(selection.channels);
    const eve = selection.eve?.filter((id) => {
      const channel = projectChannelIds.find(
        (candidate) => id === `channel/${candidate}`
      );
      if (!channel) {
        return true;
      }
      channels.add(channel);
      return false;
    });
    return {
      ...selection,
      ...(channels.size > 0 && { channels: [...channels] }),
      ...(eve !== undefined && { eve }),
    };
  }
);

type InstallationSelection = z.infer<typeof installationSelectionSchema>;

// A target can require an ordinary web plugin. Installing the plugin never
// selects the target, including when another registry uses the same plugin ID.
export const electronPlugin = "desktop";
export const targetPlugins = (selection: Readonly<InstallationSelection>) => {
  const app: Application = applications[selection.app?.kind ?? "chat"];
  const targets = new Set(
    app.optional.flatMap((item) =>
      selection.eve?.includes(item.id) === true ? (item.plugins ?? []) : []
    )
  );
  if (selection.targets?.includes("electron") === true) {
    targets.add(electronPlugin);
  }
  for (const source of selection.plugins) {
    targets.delete(localPluginId(source));
  }
  return [...targets];
};

export const composerPickerChoice = (
  selection: Readonly<InstallationSelection>
) => {
  const ids = new Set(selection.plugins.map(localPluginId));
  return (
    pickerOptions.find((option) => "plugin" in option && ids.has(option.plugin))
      ?.value ?? "none"
  );
};

export const withComposerPickerChoice = (
  selection: Readonly<InstallationSelection>,
  choice: ReturnType<typeof composerPickerChoice>
): InstallationSelection => {
  const plugins = selection.plugins.filter((id) => !isPickerPlugin(id));
  const selected = pickerOptionsFor(
    applications[selection.app?.kind ?? "chat"]
  ).find((option) => option.value === choice);
  if (!selected) {
    throw new Error("Model selection is unavailable for this application.");
  }
  if ("plugin" in selected) {
    plugins.push(selected.plugin);
  }
  return { ...selection, plugins };
};

// The reference app demonstrates file artifacts with optional viewers.
const demoInstallation = installationSelectionSchema.parse({
  plugins: [
    "image-viewer",
    "image-gallery",
    "video-viewer",
    "streamdown-math",
    "streamdown-mermaid",
    "spreadsheet-viewer",
    "desktop",
    "projects",
    "feedback",
    "parallel-responses",
    "followup-suggestions",
    "search",
    "credits",
    "guest-chat",
    "model-preferences",
    "ai-titles",
    "sharing",
    "mcp",
    "attachment-uploads",
  ],
  gateway: "vercel",
  sandbox: "default",
  storage: { source: "vercel-blob" },
  tools: [
    "generate-image",
    "generate-video",
    "attach-workspace-file",
    "deep-research",
  ],
});
export { demoInstallation, installationSelectionSchema };
export type { InstallationSelection };
