import type { InactiveSettings } from "../../../registry/project-configuration";
import { log } from "@clack/prompts";
import type { Option } from "@clack/prompts";
import { back, choose, chooseMany, promptValue } from "#cli/helpers/prompts";
import { editGateway } from "#cli/helpers/create-providers";
import { itemAddress, listTools, readItem } from "#cli/registry/shadcn";
import { registryItems } from "../../../registry/registry-items";
import { resolveProject, isBoardSync } from "../../../registry/project-plan";
import {
  installationCatalog,
  resolveInstallationSelection,
} from "../../../registry/installation-catalog";
import type { InstallationSelection } from "../../../registry/installation";
import { toolDefinitionSchema } from "../../../registry/metadata";
import {
  agentModelId,
  agentReasoningLevels,
  modelIdIssue,
  defaultAgentConfiguration,
} from "../../../registry/agent-configuration";
import {
  eveCategories,
  eveRegistriesSchema,
} from "../../../registry/eve-catalog";
import { createCatalog } from "../../../registry/create-catalog";
import type { MediaKind } from "../../../registry/provider-capabilities";
import {
  agentPresetIds,
  agentPresets,
  applyAgentPreset,
} from "../../../registry/agent-presets";
import { applications } from "../../../registry/applications";
import { projectChannelIds } from "../../../registry/project-channels";

import {
  agentCapability,
  capabilityPolicy,
  presetChoices,
  resolveAgentCapabilities,
} from "../../../registry/agent-capabilities";

const editPresetCapabilities = async (selection: InstallationSelection) => {
  const app = selection.app?.kind ?? "chat";
  const current = resolveAgentCapabilities(app, selection).selected;
  const options = [...presetChoices, ...applications[app].optional]
    .filter((item) => agentCapability(app, item.id).issue === undefined)
    .map(({ id, title, description }) => ({
      value: id,
      label: title,
      hint: description,
    }));
  const capabilities = await chooseMany(
    "Which agent capabilities would you like to enable?",
    options,
    current.filter((id) => options.some((option) => option.value === id))
  );
  if (capabilities !== undefined) {
    const policy = capabilityPolicy(app);
    const missing = capabilities.flatMap(
      (id) => policy.dependencyIssue(id, capabilities, selection.channels) ?? []
    );
    if (missing.length) {
      log.warn(missing.join(" "));
      return;
    }
    selection.agent = {
      ...(selection.agent ?? defaultAgentConfiguration),
      defaultTools: false,
      disabledDefaultTools: undefined,
    };
    selection.eve = [
      ...current.filter((id) => !options.some((option) => option.value === id)),
      ...capabilities,
    ];
  }
};

const mediaSlots = { image: "generateImage", video: "generateVideo" } as const;

const toolOptions = (
  items: Parameters<typeof installationCatalog>[0]
): Option<string>[] =>
  installationCatalog(items).map((item) => ({
    value: item.name,
    label: item.title,
    hint: item.description,
  }));

export const externalMedia = async (
  cwd: string,
  kind: MediaKind,
  source: string
): Promise<string> => {
  const address = itemAddress(source, "tool");
  const item = await readItem(address, cwd);
  const definition = toolDefinitionSchema.parse(item.meta?.chatjs);
  if (definition.slot !== mediaSlots[kind]) {
    throw new Error(`Selected tool must declare the ${mediaSlots[kind]} slot.`);
  }
  return address;
};

const appToolOptions = async (cwd: string): Promise<Option<string>[]> => {
  const builtins = toolOptions(
    registryItems.filter(
      (item) => toolDefinitionSchema.safeParse(item.meta?.chatjs).success
    )
  );
  try {
    const items = await listTools(cwd);
    const discovered = items.filter((item) => {
      const definition = toolDefinitionSchema.safeParse(item.meta?.chatjs);
      return (
        !("hidden" in item && item.hidden === true) &&
        definition.success &&
        definition.data.slot === undefined &&
        !builtins.some((builtin) => builtin.value === definition.data.id)
      );
    });
    return [...builtins, ...toolOptions(discovered)];
  } catch {
    return builtins;
  }
};

const editAppTools = async (
  selection: InstallationSelection,
  cwd: string
): Promise<void> => {
  const options = await appToolOptions(cwd);
  const externalTools = selection.tools.filter(
    (id) =>
      !options.some(
        (option) =>
          itemAddress(option.value, "tool") === itemAddress(id, "tool")
      )
  );
  options.push(...externalTools.map((value) => ({ label: value, value })));
  const selected = await chooseMany(
    "Which ChatJS tools would you like to enable?",
    options,
    options
      .filter((option) =>
        selection.tools.some(
          (id) => itemAddress(option.value, "tool") === itemAddress(id, "tool")
        )
      )
      .map((option) => option.value)
  );
  if (selected !== undefined) {
    selection.tools = selected;
  }
};

export const editExternalMedia = async (
  selection: InstallationSelection,
  cwd: string,
  kind?: MediaKind
): Promise<boolean> => {
  let mediaKind: MediaKind;
  let source: string | undefined;
  for (;;) {
    /* eslint-disable no-await-in-loop -- Esc from the address returns to the media picker. */
    const choice =
      kind ??
      (await choose("Which media tool would you like to use?", [
        { value: "image", label: createCatalog.imageGenerationTool.label },
        { value: "video", label: createCatalog.videoGenerationTool.label },
        back,
      ]));
    if (choice !== "image" && choice !== "video") {
      return false;
    }
    mediaKind = choice;
    source = await promptValue(
      `Enter an external ${mediaKind} generation tool registry address`
    );
    if (source !== undefined) {
      break;
    }
    if (kind !== undefined) {
      return false;
    }
    /* eslint-enable no-await-in-loop */
  }
  const address = await externalMedia(cwd, mediaKind, source);
  const existing = await Promise.all(
    selection.tools.map(async (tool) => {
      const item = await readItem(itemAddress(tool, "tool"), cwd);
      const definition = toolDefinitionSchema.parse(item.meta?.chatjs);
      return definition.slot === mediaSlots[mediaKind] ? undefined : tool;
    })
  );
  selection.tools = [...existing.filter((tool) => tool !== undefined), address];
  return true;
};

const loadEveCatalog = async (selection: InstallationSelection) => {
  const items = await createCatalog.eveItem.choices.load();
  return items.filter(
    (item) =>
      agentCapability(selection.app?.kind ?? "chat", item.id).kind ===
        "native" && !presetChoices.some(({ id }) => id === item.id)
  );
};

const editEveCategory = async (
  selection: InstallationSelection,
  category: string,
  items: Awaited<ReturnType<typeof loadEveCatalog>>,
  label: string
): Promise<void> => {
  const options = items
    .filter((item) =>
      category === "other"
        ? !Object.hasOwn(eveCategories, item.category)
        : item.category === category
    )
    .map((item) => ({
      value: item.id,
      label: item.title,
      hint: item.description,
    }));
  if (!options.length) {
    log.info(
      `No catalog entries for ${label}. You can add a capability by address.`
    );
    return;
  }
  const current = selection[createCatalog.eveItem.target] ?? [];
  const selected = await chooseMany(
    label,
    options,
    current.filter((id) => options.some((option) => option.value === id))
  );
  if (selected === undefined) {
    return;
  }
  selection[createCatalog.eveItem.target] = [
    ...current.filter((id) => !options.some((option) => option.value === id)),
    ...selected,
  ];
};

const editEveAddresses = async (
  selection: InstallationSelection
): Promise<void> => {
  for (;;) {
    /* eslint-disable no-await-in-loop -- Reopen capability actions after a form is submitted or cancelled. */
    const current = selection[createCatalog.eveItem.target] ?? [];
    const action = await choose("EVE capabilities by address", [
      { value: "add", label: "Add a capability" },
      ...(current.length
        ? [{ value: "remove", label: "Review selected capabilities" }]
        : []),
      back,
    ]);
    if (action === back.value) {
      return;
    }
    if (action === "add") {
      const id = await promptValue(
        "Enter an EVE item ID, @skills address or public HTTPS item URL",
        undefined,
        (value) => {
          const parsed = createCatalog.eveItem.choices.parseId.safeParse(
            value.trim()
          );
          if (!parsed.success) {
            return parsed.error.issues[0]?.message;
          }
          return agentCapability(selection.app?.kind ?? "chat", parsed.data)
            .issue;
        }
      );
      if (id !== undefined) {
        const namespace = id.startsWith("@") ? id.split("/")[0] : undefined;
        if (
          namespace !== undefined &&
          namespace !== "@chatjs" &&
          namespace !== "@skills" &&
          selection.eveRegistries?.[namespace] === undefined
        ) {
          const template = await promptValue(
            `Enter the registry URL template for ${namespace}`,
            undefined,
            (value) => {
              const parsed = eveRegistriesSchema.safeParse({
                [namespace]: value.trim(),
              });
              return parsed.success
                ? undefined
                : parsed.error.issues[0]?.message;
            }
          );
          if (template === undefined) {
            continue;
          }
          selection.eveRegistries = {
            ...selection.eveRegistries,
            [namespace]: template,
          };
        }
        selection[createCatalog.eveItem.target] = [
          ...new Set([...(selection[createCatalog.eveItem.target] ?? []), id]),
        ];
      }
    }
    if (action === "remove") {
      const selected = await chooseMany(
        "Keep selected capabilities",
        current.map((id) => ({ value: id, label: id })),
        current
      );
      if (selected !== undefined) {
        selection[createCatalog.eveItem.target] = selected;
      }
    }
    /* eslint-enable no-await-in-loop */
  }
};

const editAgentTools = async (
  selection: InstallationSelection,
  cwd: string,
  getCatalog: () => ReturnType<typeof loadEveCatalog>
): Promise<void> => {
  const { registryTools } = applications[selection.app?.kind ?? "chat"];

  for (;;) {
    /* eslint-disable no-await-in-loop -- Tools returns here after each edit. */
    const action = await choose("Tools", [
      ...(registryTools
        ? [{ value: "app", label: createCatalog.tool.label }]
        : []),
      {
        value: "default",
        label: "Tools, skills and instructions",
      },
      { value: "eve", label: "More EVE tools" },
      ...(registryTools
        ? [{ value: "media", label: "External media tool" }]
        : []),
      back,
    ]);
    if (action === back.value) {
      return;
    }
    if (action === "app") {
      await editAppTools(selection, cwd);
    }
    if (action === "default") {
      await editPresetCapabilities(selection);
    }
    if (action === "media") {
      await editExternalMedia(selection, cwd);
    }
    if (action === "eve") {
      await editEveCategory(
        selection,
        "tool",
        await getCatalog(),
        eveCategories.tool
      );
    }
    /* eslint-enable no-await-in-loop */
  }
};

const editModel = async (selection: InstallationSelection) => {
  const agent = selection.agent ?? defaultAgentConfiguration;
  const model = await promptValue(
    "Model ID (leave blank for the default)",
    agent.model,
    (value) =>
      !value.trim() || agentModelId.safeParse(value).success
        ? undefined
        : modelIdIssue
  );
  if (model === undefined) {
    return;
  }
  const effort = await choose(
    "Reasoning effort",
    [...agentReasoningLevels.map((value) => ({ value, label: value })), back],
    agent.reasoning
  );
  const reasoning = agentReasoningLevels.find((value) => value === effort);
  if (reasoning !== undefined) {
    selection.agent = { ...agent, model: model || undefined, reasoning };
  }
};
const editConnectedBoard = async (
  selection: InstallationSelection,
  cwd: string,
  inactive: InactiveSettings
) => {
  const choices = applications.board.optional.filter(({ id }) =>
    isBoardSync(id)
  );
  const selected = await chooseMany(
    "Sync with Board",
    choices.map(({ id, title }) => ({ value: id, label: title })),
    selection.eve?.filter(isBoardSync) ?? []
  );
  if (selected !== undefined) {
    selection.eve = [
      ...(selection.eve ?? []).filter((id) => !isBoardSync(id)),
      ...selected,
    ];
  }
  const { infrastructure } = resolveInstallationSelection(
    selection,
    installationCatalog(registryItems)
  );
  if (infrastructure.appGateway) {
    await editGateway(selection, cwd, inactive);
  }
};

const editWorker = async (
  selection: InstallationSelection,
  cwd: string,
  inactive: InactiveSettings = {}
): Promise<void> => {
  const categories = [
    ...Object.entries(eveCategories).map(([value, label]) => ({
      value,
      label,
    })),
    { value: "other", label: "Other EVE capabilities" },
  ];
  let loaded: Awaited<ReturnType<typeof loadEveCatalog>> | undefined;
  const getCatalog = async () => {
    loaded ??= await loadEveCatalog(selection);
    return loaded;
  };
  for (;;) {
    // eslint-disable-next-line no-await-in-loop -- Agent can be edited in any order.
    const section = await choose("What would you like to configure in Agent?", [
      { value: "preset", label: "Apply an agent preset" },
      ...categories,
      { value: "model", label: "Model and reasoning" },
      ...(applications[selection.app?.kind ?? "chat"].web
        ? [{ value: "gateway", label: createCatalog.gateway.label }]
        : []),
      { value: "address", label: "Manage capabilities by address" },
      back,
    ]);
    if (section === back.value) {
      return;
    }
    /* eslint-disable no-await-in-loop -- Each selection edits the current Agent configuration. */
    if (section === "preset") {
      const id = await choose("Which starting capabilities?", [
        ...agentPresetIds.map((value) => ({
          value,
          label: agentPresets[value].label,
          hint: agentPresets[value].description,
        })),
        back,
      ]);
      const preset = agentPresetIds.find((value) => value === id);
      if (preset) {
        Object.assign(selection, applyAgentPreset(selection, preset));
      }
    } else if (section === "channel") {
      const channels = await chooseMany(
        "Which channels should receive messages for this agent?",
        projectChannelIds.map((value) => ({ value, label: value })),
        selection.channels ?? []
      );
      if (channels !== undefined) {
        const policy = capabilityPolicy(selection.app?.kind ?? "chat");
        const conflicts = channels.flatMap(
          (channel) =>
            policy.dependencyIssue(`channel/${channel}`, selection.eve ?? []) ??
            []
        );
        if (conflicts.length) {
          log.warn(conflicts.join(" "));
          continue;
        }
        selection.channels = projectChannelIds.filter((channel) =>
          channels.includes(channel)
        );
      }
    } else if (section === "model") {
      await editModel(selection);
    } else if (section === "gateway") {
      await editGateway(selection, cwd, inactive);
    } else if (section === "address") {
      await editEveAddresses(selection);
    } else if (section === "tool") {
      await editAgentTools(selection, cwd, getCatalog);
    } else {
      const category = categories.find(({ value }) => value === section);
      if (category) {
        await editEveCategory(
          selection,
          section,
          await getCatalog(),
          category.label
        );
      }
    }
    /* eslint-enable no-await-in-loop */
  }
};

export const editAgent = async (
  selection: InstallationSelection,
  cwd: string,
  inactive: InactiveSettings = {}
) => {
  const edit = resolveProject(selection).infrastructure.channelOnly
    ? editConnectedBoard
    : editWorker;
  await edit(selection, cwd, inactive);
};
