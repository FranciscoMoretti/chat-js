import type { AppPlugins } from "../../../registry/infrastructure";
import { resolveAgentCapabilities } from "../../../registry/agent-capabilities";
import {
  resolveInfrastructure,
  hostingTargets,
  databaseChoices,
  databaseProviders,
} from "../../../registry/infrastructure";
import {
  agentConnection,
  applicationForTarget,
  selectHostingTarget,
  selectBackend,
  selectWorkflows,
} from "../../../registry/project-configuration";
import type { InactiveSettings } from "../../../registry/project-configuration";
import { applyFactoryTemplate } from "../../../registry/project-templates";
import type { AgentPresetId } from "../../../registry/agent-presets";
import { applyAgentPreset } from "../../../registry/agent-presets";
import { applications, defaultPlugins } from "../../../registry/applications";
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
import { defaultAgentConfiguration } from "../../../registry/agent-configuration";
import { ProviderRequirementError } from "#cli/utils/installation-requirements";

import {
  composerPickerChoice,
  isPickerPlugin,
  withComposerPickerChoice,
  pickerOptionsFor,
  authProviderLabels,
  defaultAuthProviders,
  installationSelectionSchema,
} from "../../../registry/installation";
import {
  defaultProviders,
  createCatalog,
  registryChoices,
  createSections,
  supportsCreateSection,
  createFieldKeys,
} from "../../../registry/create-catalog";
import { createFlag } from "./selection-options";
import type { CreateSelectionFlags } from "./selection-options";

interface Draft {
  inactive: InactiveSettings;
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
  const app = applications[flags.app];
  const tools = ["tool", "imageGenerationTool", "videoGenerationTool"] as const;
  const supplied = [
    ...(app.registryTools
      ? []
      : tools.filter((flag) => flags[flag] !== undefined)),
    ...(!app.infrastructure.sandbox && flags.sandboxProvider !== undefined
      ? ["sandboxProvider" as const]
      : []),
  ];
  if (supplied.length) {
    throw new Error(
      `${app.label} does not support ${supplied.map(createFlag).join(", ")}. Install portable capabilities with --eve-item.`
    );
  }
  return applicationForTarget(
    flags.app,
    hostingFromFlags(flags),
    flags.boardBackend
  );
};

const providerSelection = (
  flags: AppFlags,
  app: InstallationSelection["app"],
  selected: Partial<InstallationSelection>
) => {
  const defaults = defaultProviders({ app, hosting: hostingFromFlags(flags) });
  return {
    gateway: selected.gateway ?? defaults.gateway,
    sandbox: selected.sandbox ?? defaults.sandbox,
    storage:
      flags.storageProvider === undefined && flags.storageConfig === undefined
        ? defaults.storage
        : {
            source:
              flags.storageProvider ??
              defaults.storage?.source ??
              createCatalog.storageProvider.defaultValue,
            options: flags.storageConfig ?? {},
          },
  };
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
    resolveInfrastructure({ app }).includedStorage &&
    (flags.storageProvider !== undefined || flags.storageConfig !== undefined)
  ) {
    throw new Error(
      "Managed Board includes file storage. Select --board-backend postgres for a separate provider."
    );
  }
  return flags.connectAgent === true ? agentConnection(app, true) : app;
};

const applyPluginDefaults = (
  id: ApplicationId,
  plugins: Map<string, string>
) => {
  const host = applications[id];
  // Picker defaults are resolved after reading turn-model contributions.
  for (const plugin of defaultPlugins(host)) {
    if (!isPickerPlugin(plugin) && !plugins.has(pluginAddress(plugin))) {
      plugins.set(pluginAddress(plugin), plugin);
    }
  }
};

const applyAgentFlags = (
  initial: InstallationSelection,
  flags: AppFlags
): InstallationSelection => {
  // Flags are explicit overrides applied after the same preset expansion as Create.
  const base = { ...initial, eve: undefined };
  let project = initial;
  if (flags.projectTemplate) {
    project = applyFactoryTemplate(base);
  } else if (flags.agentPreset) {
    project = applyAgentPreset(base, flags.agentPreset);
  }
  const disabled = [
    ...new Set([
      ...(flags.agentConfig?.disabledDefaultTools ?? []),
      ...(flags.disabledDefaultTool ?? []),
    ]),
  ];
  return {
    ...project,
    plugins: initial.plugins,
    eve:
      project === initial
        ? initial.eve
        : [
            ...(project.eve ?? []).filter(
              (item) => !disabled.some((id) => id === item)
            ),
            ...(initial.eve ?? []),
          ],
    agent: disabled.length
      ? {
          ...(project.agent ?? defaultAgentConfiguration),
          disabledDefaultTools: disabled,
        }
      : project.agent,
  };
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
  applyPluginDefaults(app?.kind ?? "chat", plugins);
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
  const providers = providerSelection(flags, app, selected);
  const initial: InstallationSelection = {
    ...selected,
    ...providers,
    app,
    hosting: hostingFromFlags(flags),
    targets: flags.electron === true ? ["electron"] : undefined,
    plugins: [...plugins.values()],
    tools: [...new Set([...(selected.tools ?? []), ...tools])],
  };
  return installationSelectionSchema.parse(applyAgentFlags(initial, flags));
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
  const pickerOptions = pickerOptionsFor(
    applications[draft.selection.app?.kind ?? "chat"]
  );
  const groups = groupAppPlugins(
    installationCatalog(items),
    draft.selection.app?.kind
  );
  for (;;) {
    // eslint-disable-next-line no-await-in-loop -- Each menu visit edits the current selection.
    const section = await choose(
      "Which plugin group would you like to configure?",
      [
        ...(pickerOptions.length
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
  ...(plan.web ? [{ value: "auth", label: createCatalog.auth.label }] : []),
  ...(plan.backendChoices.filter((choice) => !choice.disabled).length > 1
    ? [{ value: "backend", label: plan.backendLabel }]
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
        draft,
        selectHostingTarget(
          draft.selection,
          createCatalog.hosting.schema.parse(target),
          draft.inactive
        )
      );
    } else if (section === "auth") {
      draft.selection.auth = await promptAuth(draft.selection.auth, true);
      const access = await choose(
        "Who can use the app?",
        [
          { value: "open", label: "Anyone who signs in" },
          {
            value: "restricted",
            label: "Approved domains or emails",
            hint: "Configure the allowlist on the server.",
          },
        ],
        draft.selection.restrictAccess === true ? "restricted" : "open"
      );
      draft.selection.restrictAccess =
        access === "restricted" ? true : undefined;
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
    } else if (section === "backend") {
      const backend = await choose(
        plan.backendLabel,
        [...plan.backendChoices.filter((choice) => !choice.disabled), back],
        plan.backend
      );
      if (backend !== back.value) {
        const choice = plan.backendChoices.find(
          (item) => item.value === backend && !item.disabled
        );
        if (choice) {
          Object.assign(
            draft,
            selectBackend(draft.selection, choice.value, draft.inactive)
          );
        }
      }
    } else if (section === "workflows") {
      const workflows = await choose("Workflow storage", [
        { value: "local", label: "Local disk" },
        { value: "postgres", label: "PostgreSQL" },
      ] as const);
      if (workflows === plan.workflows) {
        continue;
      }
      Object.assign(
        draft,
        selectWorkflows(
          draft.selection,
          createCatalog.workflows.schema.parse(workflows),
          draft.inactive
        )
      );
    } else if (section === "storage") {
      await editStorage(draft.selection, cwd);
    } else if (section === "sandbox") {
      await editSandbox(draft.selection, cwd);
    }
    /* eslint-enable no-await-in-loop */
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
        ? await edit(draft.selection, cwd, draft.inactive)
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
  if (resolveInfrastructure(selection).channelOnly) {
    return ["Connected worker", catalogTitles(eve ?? [])]
      .filter(Boolean)
      .join(" · ");
  }
  const sandboxName =
    sandboxOptions.find(({ value }) => value === sandbox)?.label ?? sandbox;
  const id = app?.kind ?? "chat";
  const { selected } = resolveAgentCapabilities(id, selection);
  const worker = [
    `${selected.length} selected capabilities`,
    selection.agent?.model,
    applications[id].infrastructure.sandbox && sandboxName,
  ]
    .filter(Boolean)
    .join(" · ");
  const capabilities = [...tools, ...(eve ?? [])];
  return capabilities.length > 0
    ? `${worker} · ${catalogTitles(capabilities)}`
    : worker;
};

const summarize = (
  selection: Readonly<InstallationSelection>,
  preset: string | undefined,
  shadcnArgs: readonly string[],
  targetPlugins?: AppPlugins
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
  const plan = resolveInfrastructure(selection, targetPlugins);
  const services = [
    plan.target,
    plan.database && databaseChoices[plan.database].label,
    plan.backend && `${applications[plan.app.kind].label} (${plan.backend})`,
    plan.storage !== undefined && storageName,
    plan.redis && "Redis",
    plan.channelOnly && plan.appGateway && `Board gateway · ${gatewayName}`,
  ].filter(Boolean);
  log.info(
    [
      `Appearance  ${preset ?? (shadcnArgs.length ? "Supplied shadcn options" : "Rhea")}`,
      `Plugins     ${catalogTitles(plugins) || "None selected"}`,
      `Agent       ${summarizeAgent(selection)}${plan.channelOnly ? "" : ` · ${gatewayName}`}`,
      `Setup       ${services.join(" · ")}`,
      `Platforms   ${selection.targets?.includes("electron") === true ? "Web and Electron" : "Web"}`,
      `Sign-in     ${auth.join(", ")}${selection.restrictAccess === true ? " (restricted)" : ""}`,
    ].join("\n")
  );
};

const interactiveSections = (selection: InstallationSelection) => {
  const host = applications[selection.app?.kind ?? "chat"];
  return createSections.filter((section) =>
    supportsCreateSection(host, section.value)
  );
};

const reviewDraft = (
  planned: InstallationSelection,
  draft: Draft,
  args: readonly string[],
  targetPlugins?: AppPlugins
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
    summarize(planned, draft.preset, args, targetPlugins);
  }
};
export const promptCreateMenu = async <Setup>(
  project: Readonly<{ projectName: string; targetDir: string }>,
  selection: InstallationSelection,
  shadcnArgs: readonly string[],
  prepare: (draft: Readonly<Draft>) => Promise<{
    setup: Setup;
    targetPlugins?: AppPlugins;
    selection: Readonly<InstallationSelection>;
  }>
): Promise<{ setup: Setup; appearance: readonly string[] }> => {
  const draft: Draft = {
    inactive: {},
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
      if (action === "platforms") {
        const targets = await chooseMany(
          "Platforms (web is included)",
          [{ value: "electron", label: createCatalog.electron.label }],
          draft.selection.targets ?? []
        );
        if (targets !== undefined) {
          draft.selection.targets = targets.includes("electron")
            ? ["electron"]
            : undefined;
        }
      }
      if (action === "appearance") {
        await editAppearance(draft);
      }
      if (action === "plugins") {
        await editPlugins(draft, cwd);
      }
      if (action === "agent") {
        await editAgent(draft.selection, cwd, draft.inactive);
      }
      if (action === "setup") {
        await editSetup(draft, cwd);
      }
      if (action === "review") {
        const {
          setup,
          selection: plannedSelection,
          targetPlugins,
        } = await prepare(draft);
        reviewDraft(plannedSelection, draft, shadcnArgs, targetPlugins);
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
