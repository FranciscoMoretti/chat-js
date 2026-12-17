import {
  resolveInfrastructure,
  withHostingTarget,
  hostingTargets,
  databaseChoices,
  databaseProviders,
} from "../../../registry/infrastructure";
import { factoryProject } from "../../../registry/project-templates";
import type { AgentPresetId } from "../../../registry/agent-presets";
import { agentPresets } from "../../../registry/agent-presets";
import {
  applications,
  hasAppPlugins,
  pluginHost,
  pluginItemFor,
} from "../../../registry/applications";
import type { ApplicationId } from "../../../registry/applications";
import { decodePreset } from "shadcn/preset";
import { log } from "@clack/prompts";
import type { Option } from "@clack/prompts";
import {
  back,
  choose,
  chooseMany,
  promptAuth,
  promptValue,
} from "#cli/helpers/prompts";
import {
  selectedBoardCapabilities,
  editAgent,
  editExternalMedia,
  externalMedia,
} from "#cli/helpers/create-agent";
import {
  editGateway,
  editSandbox,
  editStorage,
  gatewayOptions,
  sandboxOptions,
  storageOptions,
} from "#cli/helpers/create-providers";
import { itemAddress, listRegistryItems } from "#cli/registry/shadcn";
import { registryItems } from "../../../registry/registry-items";
import { installationCatalog } from "../../../registry/installation-catalog";

import type { InstallationSelection } from "../../../registry/installation";
import { groupAppPlugins } from "../../../registry/create-groups";
import {
  defaultAgentConfiguration,
  enabledEveDefaultTools,
} from "../../../registry/agent-configuration";
import { ProviderRequirementError } from "#cli/utils/installation-requirements";

import {
  composerPickerChoice,
  isPickerPlugin,
  withComposerPickerChoice,
  pickerOptions,
  authProviderLabels,
  defaultAuthProviders,
  installationSelectionSchema,
} from "../../../registry/installation";
import {
  createCatalog,
  registryChoices,
  createSections,
  createFieldKeys,
  createFlag,
} from "../../../registry/create-catalog";
import type { CreateSelectionFlags } from "./selection-options";

interface Draft {
  workflowDatabase?: (typeof databaseProviders)[number];
  preset?: string;
  useDefaultModelPicker: boolean;
  selection: InstallationSelection;
}

const pluginAddress = (source: string): string => itemAddress(source, "tool");

type AppFlags = CreateSelectionFlags & {
  readonly app?: ApplicationId;
  readonly agentPreset?: AgentPresetId;
  readonly projectTemplate?: "factory";
};

const appFromFlags = (flags: AppFlags): InstallationSelection["app"] => {
  if (flags.app === undefined) {
    return undefined;
  }
  if (flags.app !== "board") {
    return applications[flags.app].selection.parse({ kind: flags.app });
  }
  const unsupported = [
    "sandboxProvider",
    "tool",
    "imageGenerationTool",
    "videoGenerationTool",
  ] as const;
  const supplied = unsupported.filter((flag) => flags[flag] !== undefined);
  if (supplied.length > 0) {
    throw new Error(
      `${supplied.map(createFlag).join(", ")} can only configure a Chat agent. Install portable Board capabilities with --eve-item.`
    );
  }
  return applications.board.selection.parse({
    kind: "board",
    backend:
      flags.boardBackend ??
      (flags.hosting === "self-hosted" ? "postgres" : "managed"),
  });
};

const providerSelection = (
  flags: AppFlags,
  app: InstallationSelection["app"],
  selected: Partial<InstallationSelection>
) => ({
  gateway:
    selected.gateway ??
    (app?.kind === "none" ? undefined : createCatalog.gateway.defaultValue),
  sandbox:
    selected.sandbox ??
    (applications[app?.kind ?? "chat"].infrastructure.sandbox
      ? createCatalog.sandboxProvider.defaultValue
      : undefined),
  storage:
    (app?.kind === "none" ||
      (app?.kind === "board" && app.backend === "managed")) &&
    flags.storageProvider === undefined &&
    flags.storageConfig === undefined
      ? undefined
      : {
          source:
            flags.storageProvider ??
            (flags.hosting === "self-hosted"
              ? "fs"
              : createCatalog.storageProvider.defaultValue),
          options: flags.storageConfig ?? {},
        },
});

const configureStartingAgent = (
  flags: AppFlags,
  selected: Partial<InstallationSelection>,
  gateway?: string
) => {
  const preset = flags.agentPreset
    ? agentPresets[flags.agentPreset].items
    : undefined;
  const initial = flags.projectTemplate ? factoryProject.eve : preset;
  if (initial) {
    const disabled = [
      ...(flags.disabledDefaultTool ?? []),
      ...(selected.agent?.disabledDefaultTools ?? []),
    ];
    selected.eve = [
      ...initial.filter((item) => !disabled.some((id) => id === item)),
      ...(selected.eve ?? []),
    ];
    selected.agent = {
      ...defaultAgentConfiguration,
      ...(flags.projectTemplate &&
        gateway === "vercel" && {
          model: factoryProject.agent.model,
        }),
      ...selected.agent,
      defaultTools: false,
    };
  }
};

const hostingFromFlags = (flags: AppFlags) =>
  flags.hosting || flags.database || flags.workflows
    ? {
        target: flags.hosting ?? "vercel",
        database: flags.database,
        workflows: flags.workflows,
      }
    : undefined;

const selectedApp = (flags: AppFlags) => {
  const app = appFromFlags(
    flags.projectTemplate ? { ...flags, app: "board" } : flags
  );
  if (flags.boardBackend && app?.kind !== "board") {
    throw new Error("--board-backend requires Board.");
  }
  if (
    app?.kind === "board" &&
    app.backend === "managed" &&
    (flags.storageProvider !== undefined || flags.storageConfig !== undefined)
  ) {
    throw new Error(
      "Managed Board includes file storage. Select --board-backend postgres for a separate provider."
    );
  }
  return app;
};

const applyPluginDefaults = (
  id: ApplicationId,
  plugins: Map<string, string>
) => {
  const host = applications[id];
  if (
    !pluginItemFor(host, createCatalog.electron.pluginId) &&
    plugins.has(pluginAddress(createCatalog.electron.pluginId))
  ) {
    throw new Error("This app does not support the desktop companion.");
  }
  // Picker defaults are resolved after reading turn-model contributions.
  for (const plugin of pluginHost(host).defaults) {
    if (!isPickerPlugin(plugin) && !plugins.has(pluginAddress(plugin))) {
      plugins.set(pluginAddress(plugin), plugin);
    }
  }
};

export const createSelectionFromFlags = async (
  cwd: string,
  flags: AppFlags
): Promise<InstallationSelection> => {
  if (
    flags.projectTemplate &&
    (flags.agentPreset || (flags.app && flags.app !== "board"))
  ) {
    throw new Error(
      "The Factory project template includes Board and the Coding preset."
    );
  }
  const app = selectedApp(flags);
  const media = [
    ["image", flags.imageGenerationTool],
    ["video", flags.videoGenerationTool],
  ] as const;
  const tools = await Promise.all(
    media.flatMap(([kind, source]) =>
      source === undefined ? [] : [externalMedia(cwd, kind, source)]
    )
  );
  const selected: Partial<InstallationSelection> = {};
  const plugins = new Map(
    flags.plugin?.map((source) => [pluginAddress(source), source])
  );
  for (const key of createFieldKeys) {
    const field = createCatalog[key];
    const value = flags[key];
    if ("target" in field && value !== undefined) {
      Object.assign(selected, { [field.target]: value });
    }
    if ("pluginId" in field) {
      const enabled = value;
      if (enabled === true) {
        plugins.set(pluginAddress(field.pluginId), field.pluginId);
      }
      if (enabled === false) {
        plugins.delete(pluginAddress(field.pluginId));
      }
    }
  }
  applyPluginDefaults(app?.kind ?? "chat", plugins);
  const providers = providerSelection(flags, app, selected);
  configureStartingAgent(flags, selected, providers.gateway);
  return installationSelectionSchema.parse({
    ...selected,
    hosting: hostingFromFlags(flags),
    app,
    plugins: [...plugins.values()],
    tools: [...new Set([...(selected.tools ?? []), ...tools])],
    agent:
      flags.disabledDefaultTool === undefined
        ? selected.agent
        : {
            ...(selected.agent ?? defaultAgentConfiguration),
            disabledDefaultTools: [
              ...new Set([
                ...(flags.agentConfig?.disabledDefaultTools ?? []),
                ...flags.disabledDefaultTool,
              ]),
            ],
          },
    ...providers,
  });
};

const catalog = installationCatalog(registryItems);
const editPluginChoices = async (
  draft: Draft,
  title: string,
  options: Option<string>[]
): Promise<void> => {
  const current = draft.selection.plugins;
  const available = new Set(options.map(({ value }) => pluginAddress(value)));
  const checked = new Set(current.map(pluginAddress));
  const selected = await chooseMany(
    title,
    options,
    options
      .filter(({ value }) => checked.has(pluginAddress(value)))
      .map(({ value }) => value)
  );
  if (selected !== undefined) {
    draft.selection.plugins = [
      ...current.filter((source) => !available.has(pluginAddress(source))),
      ...selected,
    ];
  }
};

const editAppearance = async (draft: Draft): Promise<void> => {
  for (;;) {
    /* eslint-disable no-await-in-loop -- Esc from the preset input returns to Appearance. */
    const action = await choose(
      "Which appearance preset would you like to use?",
      [
        { value: "keep", label: "Keep current preset" },
        { value: "preset", label: "Enter a shadcn preset code" },
        back,
      ]
    );
    if (action !== "preset") {
      return;
    }
    const preset = await promptValue(
      "Enter your shadcn preset code",
      draft.preset,
      (code) =>
        decodePreset(code.trim())
          ? undefined
          : "Enter a valid shadcn preset code."
    );
    if (preset !== undefined) {
      draft.preset = preset;
      return;
    }
    /* eslint-enable no-await-in-loop */
  }
};

const editPlugins = async (draft: Draft, cwd: string): Promise<void> => {
  const items = await listRegistryItems(cwd);
  const groups = groupAppPlugins(
    installationCatalog(items),
    draft.selection.app?.kind
  );
  for (;;) {
    // eslint-disable-next-line no-await-in-loop -- Each menu visit edits the current selection.
    const section = await choose(
      "Which plugin group would you like to configure?",
      [
        ...(applications[draft.selection.app?.kind ?? "chat"].modelPicker
          ? [{ value: "picker", label: "Model selection" }]
          : []),
        ...groups.map(({ title }) => ({ value: title, label: title })),
        back,
      ]
    );
    if (section === back.value) {
      return;
    }
    if (section === "picker") {
      const selectedPicker = composerPickerChoice(draft.selection);
      // eslint-disable-next-line no-await-in-loop -- Choose one picker for the current draft.
      const choice = await choose(
        "Model selection",
        [...pickerOptions, back],
        selectedPicker === "none" && draft.useDefaultModelPicker
          ? "single"
          : selectedPicker
      );
      const option = pickerOptions.find(({ value }) => value === choice);
      if (option) {
        draft.useDefaultModelPicker = false;
        draft.selection = withComposerPickerChoice(
          draft.selection,
          option.value
        );
      }
      continue;
    }
    const group = groups.find(({ title }) => title === section);
    const options = registryChoices(
      group?.items ?? [],
      createCatalog.plugin.source,
      "address"
    );
    // eslint-disable-next-line no-await-in-loop -- Each selection depends on the selected plugin group.
    await editPluginChoices(draft, section, options);
  }
};

const setupOptions = (plan: ReturnType<typeof resolveInfrastructure>) => [
  { value: "hosting", label: "Hosting" },
  ...(plan.app.kind === "board"
    ? [{ value: "board", label: "Board backend" }]
    : []),
  ...(plan.canChooseWorkflows
    ? [{ value: "workflows", label: "Workflow storage" }]
    : []),
  ...(plan.database ? [{ value: "database", label: "Database" }] : []),
  ...(plan.storage === undefined
    ? []
    : [{ value: "storage", label: "File storage" }]),
  ...(plan.sandbox ? [{ value: "sandbox", label: "Sandbox" }] : []),
  back,
];
const editSetup = async (draft: Draft, cwd: string): Promise<void> => {
  for (;;) {
    /* eslint-disable no-await-in-loop -- Each choice changes the available services. */
    const plan = resolveInfrastructure(draft.selection);
    const section = await choose("Project setup", setupOptions(plan));
    if (section === back.value) {
      return;
    }
    if (section === "hosting") {
      const target = await choose(
        "Hosting",
        hostingTargets.map((value) => ({
          value,
          label: value === "vercel" ? "Vercel" : "Self-hosted",
        })),
        plan.target
      );
      if (target === plan.target) {
        continue;
      }
      Object.assign(
        draft.selection,
        withHostingTarget(
          draft.selection,
          createCatalog.hosting.schema.parse(target)
        )
      );
    } else if (section === "database") {
      const database = await choose(
        "PostgreSQL provider",
        databaseProviders.map((value) => ({
          value,
          label: databaseChoices[value].label,
        })),
        plan.database
      );
      draft.selection.hosting = {
        ...draft.selection.hosting,
        target: plan.target,
        database: createCatalog.database.schema.parse(database),
      };
    } else if (section === "board") {
      const backend = plan.selfHosted
        ? "postgres"
        : await choose("Board backend", [
            { value: "managed", label: "Vercel-managed" },
            { value: "postgres", label: "PostgreSQL" },
          ] as const);
      draft.selection.app = {
        kind: "board",
        backend: createCatalog.boardBackend.schema.parse(backend),
      };
      if (backend === "managed") {
        delete draft.selection.storage;
      } else {
        draft.selection.storage ??= {
          source: plan.selfHosted ? "fs" : "vercel-blob",
          options: {},
        };
      }
    } else if (section === "workflows") {
      const workflows = await choose("Workflow storage", [
        { value: "local", label: "Local disk" },
        { value: "postgres", label: "PostgreSQL" },
      ] as const);
      if (workflows === plan.workflows) {
        continue;
      }
      // Local workflows cannot export a database. Remember it in the menu
      // so switching back to Postgres restores the previous provider.
      draft.workflowDatabase =
        draft.selection.hosting?.database ?? draft.workflowDatabase;
      draft.selection.hosting = {
        target: plan.target,
        workflows: createCatalog.workflows.schema.parse(workflows),
        ...(workflows === "postgres" && { database: draft.workflowDatabase }),
      };
    } else if (section === "storage") {
      await editStorage(draft.selection, cwd);
    } else if (section === "sandbox") {
      await editSandbox(draft.selection, cwd);
    }
    /* eslint-enable no-await-in-loop */
  }
};

const editApp = async (draft: Draft) => {
  const desktop = pluginItemFor(
    applications[draft.selection.app?.kind ?? "chat"],
    createCatalog.electron.pluginId
  );
  const section = await choose("App settings", [
    createCatalog.auth.menu,
    ...(desktop ? [createCatalog.electron.menu] : []),
    back,
  ]);
  if (section === "auth") {
    draft.selection.auth = await promptAuth(draft.selection.auth, true);
  }
  if (section === "platforms") {
    await editPluginChoices(draft, "Platforms (web is included)", [
      {
        value: createCatalog.electron.pluginId,
        label: createCatalog.electron.label,
      },
    ]);
  }
};

const requirementActions = {
  gateway: { label: "Go to Models & Gateways", edit: editGateway },
  storage: { label: "Go to File storage", edit: editStorage },
  sandbox: { label: "Go to Sandbox", edit: editSandbox },
};

const reviewRequirement = async (
  error: ProviderRequirementError,
  draft: Draft,
  cwd: string
): Promise<void> => {
  log.warn(error.message);
  const { label, edit } = requirementActions[error.provider];
  for (;;) {
    /* eslint-disable no-await-in-loop -- Back from a provider picker returns to the requirement. */
    const action = await choose("Complete setup before creating the app", [
      { value: "configure", label },
      ...(error.provider === "gateway"
        ? [{ value: "media", label: "Use an external media tool" }]
        : []),
      { ...back, label: "Edit selections" },
    ]);
    if (action === back.value) {
      return;
    }
    const updated =
      action === "configure"
        ? await edit(draft.selection, cwd)
        : await editExternalMedia(draft.selection, cwd, error.media);
    if (updated) {
      return;
    }
    /* eslint-enable no-await-in-loop */
  }
};

const catalogTitles = (ids: readonly string[]): string =>
  ids
    .map(
      (id) =>
        catalog.find(
          (item) => item.definition?.id === id || `@chatjs/${item.name}` === id
        )?.title ?? id
    )
    .join(", ");

const summarizeAgent = (selection: Readonly<InstallationSelection>): string => {
  const { app, sandbox, tools, eve } = selection;
  const sandboxName =
    sandboxOptions.find(({ value }) => value === sandbox)?.label ?? sandbox;
  const worker =
    app?.kind === "board"
      ? `${selectedBoardCapabilities(selection).length} selected Board capabilities`
      : `${enabledEveDefaultTools(selection.agent).length} default tools · ${sandboxName}`;
  const capabilities = [...tools, ...(eve ?? [])];
  return capabilities.length > 0
    ? `${worker} · ${catalogTitles(capabilities)}`
    : worker;
};

const summarize = (
  selection: Readonly<InstallationSelection>,
  preset: string | undefined,
  shadcnArgs: readonly string[]
): void => {
  const { gateway, plugins, storage } = selection;
  const gatewayName =
    gatewayOptions.find(({ value }) => value === gateway)?.label ?? gateway;
  const storageName =
    storageOptions.find(({ value }) => value === storage?.source)?.label ??
    storage?.source;
  const auth = (selection.auth ?? defaultAuthProviders).map(
    (provider) => authProviderLabels[provider]
  );
  const desktop = pluginAddress(createCatalog.electron.pluginId);
  const plan = resolveInfrastructure(selection);
  const services = [
    plan.target,
    plan.database && databaseChoices[plan.database].label,
    plan.app.kind === "board" && `Board (${plan.app.backend})`,
    plan.storage !== undefined && storageName,
    plan.redis && "Redis",
  ].filter(Boolean);
  log.info(
    [
      `Appearance  ${preset ?? (shadcnArgs.length ? "Supplied shadcn options" : "Rhea")}`,
      `Plugins     ${catalogTitles(plugins.filter((id) => pluginAddress(id) !== desktop)) || "None selected"}`,
      `Agent       ${summarizeAgent(selection)} · ${gatewayName}`,
      `Setup       ${services.join(" · ")}`,
      `App         ${plugins.some((id) => pluginAddress(id) === desktop) ? "Web and Electron" : "Web"} · ${auth.join(", ")}`,
    ].join("\n")
  );
};

const interactiveSections = (selection: InstallationSelection) => {
  const host = applications[selection.app?.kind ?? "chat"];
  return createSections.filter((section) => {
    if (section.value === "plugins") {
      return hasAppPlugins(host);
    }
    return host.web || section.value === "agent" || section.value === "setup";
  });
};

const reviewDraft = (
  planned: InstallationSelection,
  draft: Draft,
  args: readonly string[]
) => {
  if (planned.app?.kind === "none") {
    const plan = resolveInfrastructure(planned);
    log.info(
      [
        `Agent · ${planned.channels?.join(", ") ?? "Local API"}`,
        `Hosting · ${plan.target}`,
        `Workflows · ${plan.workflows}`,
        plan.database && `Database · ${databaseChoices[plan.database].label}`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  } else {
    summarize(planned, draft.preset, args);
  }
};
export const promptCreateMenu = async <Setup>(
  project: Readonly<{ projectName: string; targetDir: string }>,
  selection: InstallationSelection,
  shadcnArgs: readonly string[],
  prepare: (draft: Readonly<Draft>) => Promise<{
    setup: Setup;
    selection: Readonly<InstallationSelection>;
  }>
): Promise<{ setup: Setup; appearance: readonly string[] }> => {
  const draft: Draft = {
    selection,
    useDefaultModelPicker:
      applications[selection.app?.kind ?? "chat"].modelPicker,
  };
  const cwd = project.targetDir;
  for (;;) {
    /* eslint-disable no-await-in-loop -- Menu navigation is sequential and review uses the latest edits. */
    const action = await choose(`Create ${project.projectName}`, [
      { value: "review", label: "Create with current settings" },
      ...interactiveSections(selection),
    ]);
    try {
      if (action === "app") {
        await editApp(draft);
      }
      if (action === "appearance") {
        await editAppearance(draft);
      }
      if (action === "plugins") {
        await editPlugins(draft, cwd);
      }
      if (action === "agent") {
        await editAgent(draft.selection, cwd);
      }
      if (action === "setup") {
        await editSetup(draft, cwd);
      }
      if (action === "review") {
        const { setup, selection: plannedSelection } = await prepare(draft);
        reviewDraft(plannedSelection, draft, shadcnArgs);
        const answer = await choose(`Ready to create ${project.projectName}?`, [
          { value: "create", label: "Create app" },
          { ...back, label: "Edit selections" },
        ]);
        if (answer === "create") {
          return {
            setup,
            appearance:
              draft.preset === undefined
                ? shadcnArgs
                : [...shadcnArgs, "--preset", draft.preset],
          };
        }
      }
    } catch (error) {
      if (error instanceof ProviderRequirementError) {
        try {
          await reviewRequirement(error, draft, cwd);
        } catch (editError) {
          log.error(
            editError instanceof Error ? editError.message : String(editError)
          );
        }
      } else {
        log.error(error instanceof Error ? error.message : String(error));
      }
    }
    /* eslint-enable no-await-in-loop */
  }
};
