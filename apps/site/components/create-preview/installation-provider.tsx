"use client";

import {
  agentModelId,
  modelIdIssue,
  defaultAgentConfiguration,
} from "../../../../packages/registry/agent-configuration";
import { applyFactoryTemplate } from "../../../../packages/registry/project-templates";
import {
  selectApplication,
  inactiveSettingsSchema,
  selectWorkflows,
  selectHostingTarget,
  selectGateway,
  selectBackend,
} from "../../../../packages/registry/project-configuration";

import { applicationSwitchIssue } from "../create-project";
import { applySetupPreset } from "../../../../packages/registry/setup-presets";
import type { SetupPreset } from "../../../../packages/registry/setup-presets";
import type { ProjectHosting } from "../../../../packages/registry/infrastructure";
import {
  applicationIds,
  applications,
} from "../../../../packages/registry/applications";
import type { ApplicationId } from "../../../../packages/registry/applications";
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useMemo,
  useOptimistic,
  useState,
} from "react";

import { toast } from "sonner";
import { useSearchParams } from "next/navigation";
import useSWR, { mutate as refreshRegistryCache } from "swr";
import type { ReactNode } from "react";
import {
  parseAsString,
  parseAsStringLiteral,
  parseAsJson,
  useQueryStates,
} from "nuqs";

import type { HostingTarget } from "../create-interfaces";
import {
  readInstallationSelection,
  accessExportIssue,
  startingInstallation,
} from "../create-model";
import type { CreateProvider } from "../create-model";
import { resolveInstallationSelection } from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import {
  defaultAuthProviders,
  maxEveItems,
  installationSelectionSchema,
} from "../../../../packages/registry/installation";
import { serializeAppPreset } from "../../../../packages/registry/app-preset-wire";
import {
  trackRegistrySelections,
  registrySelections,
  removeRegistry,
} from "../../../../packages/registry/project-registries";
import type { RegistrySource } from "../../../../packages/registry/registry-source";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import type { ExternalRegistryCatalog } from "../../lib/external-registry";
import { loadRegistrySources, registryDiscoveryUrl } from "./registry-sources";
import type { RegistrySourcesResult } from "./registry-sources";

import {
  applyAgentPreset,
  agentPresets,
} from "../../../../packages/registry/agent-presets";
import type { AgentPresetId } from "../../../../packages/registry/agent-presets";
import type { projectChannelIds } from "../../../../packages/registry/project-channels";

type ProjectChannel = (typeof projectChannelIds)[number];

interface PresetAction {
  scope: "agent" | "setup";
  label: string;
}
type PresetUndo = PresetAction & { app: string; restore: () => void };

type InstallationContextValue = Readonly<{
  applyFactory: () => void;
  setBackend: (backend: Parameters<typeof selectBackend>[1]) => void;
  exportable: InstallationSelection | null;
  isPresetPending: boolean;
  model: string;
  invalidModel?: string;
  setModel: (model: string) => void;
  ui: ApplicationId;
  channels: readonly ProjectChannel[];
  setChannels: (channels: ProjectChannel[]) => void;
  presetUndo: PresetUndo | undefined;
  applyPreset: (id: AgentPresetId) => void;
  applySetupPreset: (preset: SetupPreset) => void;
  hostingTarget: HostingTarget;
  setHostingTarget: (hosting: HostingTarget) => void;
  requestedPlugins: readonly string[];
  setPlugins: (plugins: string[]) => void;
  projectAuth: NonNullable<InstallationSelection["auth"]>;
  projectHosting: ProjectHosting | undefined;
  setWorkflows: (value: "local" | "postgres") => void;
  setUi: (ui: ApplicationId) => void;
  catalog: readonly InstallationCatalogItem[];
  externalEveItems: readonly EveCatalogItem[];
  listedExternalAddresses: ReadonlySet<string>;
  externalRegistryUrls: ReadonlyMap<string, string>;
  registryResults: RegistrySourcesResult | undefined;
  retryRegistries: () => void;
  registrySelectionCount: (source: RegistrySource) => number;
  removeRegistry: (source: RegistrySource) => void;
  addRegistry: (
    source: RegistrySource,
    catalog: ExternalRegistryCatalog
  ) => void;
  installationIssues: readonly string[];
  resolution: ReturnType<typeof resolveInstallationSelection> | null;
  gateways: readonly CreateProvider[];
  storageProviders: readonly CreateProvider[];
  installation: InstallationSelection | null;
  activeSelection: InstallationSelection | null;

  scenario: "ready" | "mutation-error";
  update: (selection: InstallationSelection) => boolean;
}>;
const itemSummary = (items: string[]) => {
  const visible = items.slice(0, 2).join(", ");
  return items.length > 2 ? `${visible} and ${items.length - 2} more` : visible;
};

const InstallationContext = createContext<InstallationContextValue | null>(
  null
);

const noChannels: ProjectChannel[] = [];
const uiParser = parseAsStringLiteral(applicationIds);
const noSources: NonNullable<InstallationSelection["registrySources"]> = [];
const registryKey = (sources: readonly RegistrySource[]) =>
  ["external-registry-catalogs", sources.map(registryDiscoveryUrl)] as const;

// Keep an unfinished local edit available when switching back, but don't
// block exporting a connection that never sends model settings to the worker.
const modelInput = (
  selection: InstallationSelection | null,
  resolution: InstallationContextValue["resolution"],
  draft?: string
) => {
  const invalidModel =
    resolution?.infrastructure.channelOnly === true ? undefined : draft;
  return {
    invalidModel,
    model:
      invalidModel ?? selection?.agent?.model ?? resolution?.defaultModel ?? "",
  };
};

export const InstallationProvider = ({
  catalog: builtInCatalog,
  children,
}: Readonly<{
  catalog: readonly InstallationCatalogItem[];
  children: ReactNode;
}>) => {
  const { gateways, storageProviders } = useMemo(
    () => ({
      gateways: builtInCatalog.flatMap((item) =>
        item.definition?.kind === "gateway"
          ? [{ id: item.definition.id, title: item.title }]
          : []
      ),
      storageProviders: builtInCatalog.flatMap((item) =>
        item.definition?.kind === "storage"
          ? [
              {
                id: item.definition.id,
                title: item.title,
                fields: item.definition.configFields,
              },
            ]
          : []
      ),
    }),
    [builtInCatalog]
  );
  const [params, setParams] = useQueryStates({
    app: parseAsString,
    tab: parseAsString,
    ui: uiParser,
    inactive: parseAsJson((input) => inactiveSettingsSchema.parse(input)),
    // Test-only fault injection. Excluded from the installation command.
    __previewScenario: parseAsStringLiteral([
      "ready",
      "mutation-error",
    ]).withDefault("ready"),
  });
  // Keep the controls responsive while creating the shareable URL. Read the
  // committed preset from the router so a completed write cannot leave the UI
  // showing the previous selection.
  const search = useSearchParams();
  const savedPreset = search.get("app");
  const savedUi = uiParser.parse(search.get("ui") ?? "");
  const [appPreset, setAppPreset] = useOptimistic(savedPreset);
  // A pending tab write can replay the old UI and remount the focused editor.
  // Keep the UI and its preset in the same transition until the router commits.
  const [requestedUi, setRequestedUi] = useOptimistic(savedUi);
  // Get Code must agree with a link copied as soon as the dialog opens.
  const isPresetPending = appPreset !== savedPreset || requestedUi !== savedUi;
  const [presetUndo, setPresetUndo] = useState<PresetUndo>();
  const [invalidModelDraft, setInvalidModelDraft] = useState<string>();
  const imported = useMemo(() => {
    const query = new URLSearchParams();
    if (appPreset !== null) {
      query.set("app", appPreset);
    }
    return readInstallationSelection(query, gateways, storageProviders);
  }, [appPreset, gateways, storageProviders]);
  const {
    ui: activeUi,
    installation,
    inactive,
  } = useMemo(() => {
    const ui = requestedUi ?? imported?.app?.kind ?? "chat";
    const settings = params.inactive ?? {};
    if (!imported) {
      return { ui, installation: null, inactive: settings };
    }
    const result = selectApplication(imported, ui, settings);
    return { ui, installation: result.selection, inactive: result.inactive };
  }, [imported, requestedUi, params.inactive]);
  const saveInstallation = useCallback(
    (
      selection: InstallationSelection,
      changes: {
        inactive?: typeof inactive;
        ui?: ApplicationId;
        tab?: string;
      } = {},
      preset?: PresetAction
    ) => {
      const result = installationSelectionSchema.safeParse(selection);
      if (!result.success) {
        const [issue] = result.error.issues;
        toast.error("Could not update project settings", {
          description: [issue.path.join("."), issue.message]
            .filter(Boolean)
            .join(" — "),
        });
        return false;
      }
      const app = serializeAppPreset(result.data);
      if (preset) {
        const previous = { app: appPreset, inactive: params.inactive };
        const action: PresetUndo = {
          ...preset,
          app,
          restore: () => {
            setPresetUndo(undefined);
            setInvalidModelDraft(invalidModelDraft);
            const restored = setParams(previous);
            startTransition(async () => {
              setAppPreset(previous.app);
              await restored;
            });
          },
        };
        // A second click on the same preset must not replace the undo point.
        setPresetUndo((last) =>
          last?.app === app && last.label === preset.label ? last : action
        );
      } else {
        setPresetUndo(undefined);
      }
      const committed = setParams({
        inactive: Object.keys(inactive).length ? inactive : null,
        ...changes,
        app,
      });
      startTransition(async () => {
        setAppPreset(app);
        if (changes.ui !== undefined) {
          setRequestedUi(changes.ui);
        }
        await committed;
      });
      return true;
    },
    [
      appPreset,
      inactive,
      params.inactive,
      invalidModelDraft,
      setAppPreset,
      setParams,
      setRequestedUi,
    ]
  );
  const hostingTarget = installation?.hosting?.target ?? "vercel";
  const sources = installation?.registrySources ?? noSources;
  const { data: registryResults, mutate: refreshRegistries } = useSWR(
    sources.length ? registryKey(sources) : null,
    loadRegistrySources,
    {
      keepPreviousData: true,
      revalidateIfStale: false,
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    }
  );
  const {
    catalogs,
    catalog,
    externalEveItems,
    listedExternalAddresses,
    externalRegistryUrls,
  } = useMemo(() => {
    const discovered = sources.flatMap((source) => {
      const result = registryResults?.[registryDiscoveryUrl(source)];
      return result && "catalog" in result
        ? [{ source, ...result.catalog }]
        : [];
    });
    return {
      catalogs: discovered,
      catalog: [
        ...builtInCatalog,
        ...new Map(
          discovered.flatMap((entry) =>
            entry.chatjs.map(
              (item) =>
                [
                  item.address,
                  { ...item, registryUrl: entry.source.url },
                ] as const
            )
          )
        ).values(),
      ],
      externalEveItems: [
        ...new Map(
          discovered.flatMap((entry) =>
            entry.eve.map((item) => [item.id, item] as const)
          )
        ).values(),
      ],
      listedExternalAddresses: new Set(
        discovered.flatMap((entry) => entry.listed)
      ),
      externalRegistryUrls: new Map([
        ...sources.flatMap((source) =>
          (source.selected ?? []).map(
            (address) => [address, source.url] as const
          )
        ),
        ...discovered.flatMap((entry) =>
          [...entry.listed, ...entry.eve.map((item) => item.id)].map(
            (address) => [address, entry.source.url] as const
          )
        ),
      ]),
    };
  }, [sources, registryResults, builtInCatalog]);
  const { resolution, activeSelection, installationIssues } = useMemo(() => {
    if (!installation) {
      return {
        resolution: null,
        activeSelection: null,
        installationIssues: ["Invalid installation options in this link."],
      };
    }
    const parsed = installationSelectionSchema.safeParse(installation);
    if (!parsed.success) {
      return {
        resolution: null,
        activeSelection: installation,
        installationIssues: parsed.error.issues.map((issue) => issue.message),
      };
    }
    const resolved = resolveInstallationSelection(parsed.data, catalog);
    const issue = accessExportIssue(resolved.selection);
    if (issue) {
      return {
        resolution: { ...resolved, exportable: null },
        activeSelection: resolved.selection,
        installationIssues: [...resolved.issues, issue],
      };
    }
    return {
      resolution: resolved,
      activeSelection: resolved.selection,
      installationIssues: resolved.issues,
    };
  }, [installation, catalog]);
  const projectChannels = activeSelection?.channels ?? noChannels;
  const update = useCallback(
    (selection: InstallationSelection) => {
      if (!installation) {
        return saveInstallation(selection);
      }
      const { gateway } = selection;
      const next =
        gateway !== undefined && installation.gateway !== gateway
          ? selectGateway(
              { ...selection, gateway: installation.gateway },
              gateway,
              inactive
            )
          : undefined;
      const parked = next?.inactive ?? inactive;
      const tracked = trackRegistrySelections(
        installation,
        next?.selection ?? selection,
        parked,
        catalogs
      );
      if (!saveInstallation(tracked, { inactive: parked })) {
        return false;
      }
      if (next) {
        setInvalidModelDraft(undefined);
      }
      if (next?.paused === true) {
        toast.info("Saved the previous gateway’s model settings", {
          description: "Switch back to restore them.",
        });
      }
      return true;
    },
    [installation, inactive, catalogs, saveInstallation]
  );
  const { invalidModel, model } = modelInput(
    activeSelection,
    resolution,
    invalidModelDraft
  );
  const value = useMemo<InstallationContextValue>(
    () => ({
      isPresetPending,
      exportable:
        invalidModel === undefined ? (resolution?.exportable ?? null) : null,
      setBackend: (backend) => {
        if (installation) {
          const next = selectBackend(installation, backend, inactive);
          saveInstallation(next.selection, { inactive: next.inactive });
        }
      },
      applyFactory: () => {
        if (
          installation &&
          saveInstallation(
            applyFactoryTemplate(installation),
            { inactive: { ...inactive, disabled: undefined } },
            { scope: "agent", label: "Factory template" }
          )
        ) {
          setInvalidModelDraft(undefined);
        }
      },
      ui: activeUi,
      model,
      invalidModel,
      setModel: (input) => {
        if (!installation) {
          return;
        }
        if (input && !agentModelId.safeParse(input).success) {
          setPresetUndo(undefined);
          setInvalidModelDraft(input);
          return;
        }
        if (
          update({
            ...installation,
            agent: {
              ...(installation.agent ?? defaultAgentConfiguration),
              model: input || undefined,
            },
          })
        ) {
          setInvalidModelDraft(undefined);
        }
      },
      channels: projectChannels,
      setChannels: (channels) => {
        if (installation) {
          saveInstallation({ ...installation, channels });
        }
      },
      hostingTarget,
      setHostingTarget: (target) => {
        if (target !== hostingTarget) {
          const next = selectHostingTarget(
            installation ?? startingInstallation,
            target,
            inactive
          );
          saveInstallation(next.selection, { inactive: next.inactive });
        }
      },
      projectHosting: activeSelection?.hosting,
      setWorkflows: (workflows) => {
        if (installation) {
          const next = selectWorkflows(installation, workflows, inactive);
          saveInstallation(next.selection, { inactive: next.inactive });
        }
      },
      requestedPlugins: installation?.plugins ?? [],
      setPlugins: (plugins) => {
        if (installation) {
          update({ ...installation, plugins });
        }
      },
      projectAuth: installation?.auth ?? defaultAuthProviders,
      presetUndo: presetUndo?.app === appPreset ? presetUndo : undefined,
      applySetupPreset: (preset) => {
        if (installation) {
          saveInstallation(
            applySetupPreset(installation, preset),
            {},
            {
              scope: "setup",
              label: preset.label,
            }
          );
        }
      },
      applyPreset: (id) => {
        saveInstallation(
          applyAgentPreset(installation ?? startingInstallation, id),
          { inactive: { ...inactive, disabled: undefined } },
          { scope: "agent", label: agentPresets[id].label }
        );
      },
      setUi: (ui) => {
        const error = applicationSwitchIssue(activeUi, ui, model, installation);
        if (error !== undefined) {
          toast.error(error);
          return;
        }
        if (!installation || activeUi === ui) {
          return;
        }
        const {
          selection,
          excluded,
          deferred,
          inactive: paused,
        } = selectApplication(installation, ui, inactive);
        if (
          !saveInstallation(selection, { ui, tab: "app", inactive: paused })
        ) {
          return;
        }
        if (deferred.length) {
          toast.info(
            `Kept ${deferred.length} agent ${deferred.length === 1 ? "item" : "items"} inactive`,
            {
              description: `The limit is ${maxEveItems}. Remove items and switch back to restore ${itemSummary(deferred)}.`,
            }
          );
        }
        if (excluded.length) {
          toast.info(
            `Some agent items are unavailable in ${applications[ui].label}`,
            { description: itemSummary(excluded) }
          );
        }
      },
      catalog,
      externalEveItems,
      listedExternalAddresses,
      externalRegistryUrls,
      registryResults,
      retryRegistries: () => {
        void refreshRegistries();
      },
      registrySelectionCount: (source) =>
        installation
          ? registrySelections(installation, inactive, source).length
          : 0,
      removeRegistry: (source) => {
        if (!installation) {
          return;
        }
        const next = removeRegistry(installation, source, inactive);
        if (
          saveInstallation(next.selection, { inactive: next.inactive }) &&
          next.resetGateway
        ) {
          setInvalidModelDraft(undefined);
        }
      },
      addRegistry: (source, newCatalog) => {
        if (!installation) {
          return;
        }
        const registrySources = [...sources, source];
        const key = registryKey(registrySources);
        void refreshRegistryCache(
          key,
          async () => {
            const data = await loadRegistrySources(
              registryKey(
                sources.filter(
                  (existing) =>
                    registryResults?.[registryDiscoveryUrl(existing)] ===
                    undefined
                )
              )
            );
            return {
              ...registryResults,
              ...data,
              [registryDiscoveryUrl(source)]: { catalog: newCatalog },
            };
          },
          { revalidate: false }
        );
        saveInstallation({ ...installation, registrySources });
      },
      resolution,
      installationIssues:
        invalidModel === undefined
          ? installationIssues
          : [modelIdIssue, ...installationIssues],
      gateways,
      storageProviders,
      installation,
      activeSelection,
      scenario: params.__previewScenario,
      update,
    }),
    [
      activeUi,
      appPreset,
      isPresetPending,
      presetUndo,
      catalog,
      externalEveItems,
      listedExternalAddresses,
      externalRegistryUrls,
      registryResults,
      refreshRegistries,
      resolution,
      installationIssues,
      model,
      invalidModel,
      gateways,
      storageProviders,
      installation,
      saveInstallation,
      update,
      activeSelection,
      inactive,

      params.__previewScenario,
      projectChannels,
      hostingTarget,
      sources,
    ]
  );
  return <InstallationContext value={value}>{children}</InstallationContext>;
};

export const useInstallation = (): InstallationContextValue => {
  const value = useContext(InstallationContext);
  if (!value) {
    throw new Error("Create requires InstallationProvider.");
  }
  return value;
};
