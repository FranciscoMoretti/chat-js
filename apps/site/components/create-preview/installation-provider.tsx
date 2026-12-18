"use client";

import { readProjectDraft, resolveCreateProject } from "../create-project";
import type { ProjectControls } from "../create-project";
import { setupPresetChanges } from "../create-setup-presets";
import type { SetupPreset } from "../create-setup-presets";
import { withHostingTarget } from "../../../../packages/registry/infrastructure";
import type { ProjectHosting } from "../../../../packages/registry/infrastructure";
import { applicationIds } from "../../../../packages/registry/applications";
import type { ApplicationId } from "../../../../packages/registry/applications";
import { factoryProject } from "../../../../packages/registry/project-templates";
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useMemo,
  useOptimistic,
  useState,
} from "react";
import { z } from "zod";
import { toast } from "sonner";
import { useSearchParams } from "next/navigation";
import useSWR, { mutate as refreshRegistryCache } from "swr";
import type { ReactNode } from "react";
import {
  parseAsArrayOf,
  parseAsString,
  parseAsStringLiteral,
  parseAsJson,
  useQueryStates,
} from "nuqs";
import {
  boardItemsFor,
  boardAgentIssue,
  withBoardAgent,
  validBoardModel,
  supportsBoardItem,
  isBundledBoardItem,
} from "../create-board-agent";
import type { BoardAgentDraft } from "../create-board-agent";
import {
  defaultFactoryBoardBackend,
  defaultFactoryGateway,
  factoryBoardBackends,
} from "../create-interfaces";
import type { FactoryBoardBackend, HostingTarget } from "../create-interfaces";
import {
  readInstallationSelection,
  startingInstallation,
} from "../create-model";
import type { CreateProvider } from "../create-model";
import {
  resolveInstallationSelection,
  catalogItemAddress,
} from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import {
  defaultAuthProviders,
  installationSelectionSchema,
} from "../../../../packages/registry/installation";
import { serializeAppPreset } from "../../../../packages/registry/app-preset-wire";
import { registryItemTemplate } from "../../../../packages/registry/registry-source";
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
  ui: ApplicationId;
  channels: readonly ProjectChannel[];
  setChannels: (channels: ProjectChannel[]) => void;
  presetUndo: PresetUndo | undefined;
  applyPreset: (id: AgentPresetId) => void;
  applyFactory: () => void;
  applySetupPreset: (preset: SetupPreset) => void;
  boardAgent: Readonly<BoardAgentDraft>;
  boardModel: string;
  factoryGateway: Readonly<{
    id: string;
    title: string;
    requirements: readonly string[];
  }>;
  setFactoryGateway: (id: string) => void;
  boardBackend: FactoryBoardBackend;
  hostingTarget: HostingTarget;
  setHostingTarget: (hosting: HostingTarget) => void;
  requestedPlugins: readonly string[];
  setPlugins: (plugins: string[]) => void;
  factoryStorage: Readonly<{
    selection: NonNullable<InstallationSelection["storage"]>;
    title: string;
    requirements: readonly string[];
  }>;
  projectAuth: NonNullable<InstallationSelection["auth"]>;
  projectHosting: ProjectHosting | undefined;
  setWorkflows: (value: "local" | "postgres") => void;
  setBoardBackend: (backend: FactoryBoardBackend) => void;
  updateBoardAgent: (options: Readonly<Partial<BoardAgentDraft>>) => void;
  setUi: (ui: ApplicationId) => void;
  catalog: readonly InstallationCatalogItem[];
  externalEveItems: readonly EveCatalogItem[];
  listedExternalAddresses: ReadonlySet<string>;
  externalRegistryUrls: ReadonlyMap<string, string>;
  registryResults: RegistrySourcesResult | undefined;
  retryRegistries: () => void;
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
  projectControls: ProjectControls;
  scenario: "ready" | "mutation-error";
  update: (selection: InstallationSelection) => boolean;
}>;
const InstallationContext = createContext<InstallationContextValue | null>(
  null
);

const noChannels: ProjectChannel[] = [];
const noSources: NonNullable<InstallationSelection["registrySources"]> = [];
const registryKey = (sources: readonly RegistrySource[]) =>
  ["external-registry-catalogs", sources.map(registryDiscoveryUrl)] as const;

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
    ui: parseAsStringLiteral(applicationIds),
    boardItems: parseAsArrayOf(parseAsString),
    pluginDrafts: parseAsJson(
      z.partialRecord(z.enum(applicationIds), z.array(z.string()))
    ),
    workerWorkflows: parseAsStringLiteral(["local", "postgres"] as const),
    boardBackend: parseAsStringLiteral(factoryBoardBackends).withDefault(
      defaultFactoryBoardBackend
    ),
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
  const [appPreset, setAppPreset] = useOptimistic(search.get("app"));
  const [presetUndo, setPresetUndo] = useState<PresetUndo>();
  const [invalidModel, setInvalidModel] = useState<string>();
  const imported = useMemo(() => {
    const query = new URLSearchParams();
    if (appPreset !== null) {
      query.set("app", appPreset);
    }
    return readInstallationSelection(query, gateways, storageProviders);
  }, [appPreset, gateways, storageProviders]);
  const activeUi = params.ui ?? imported?.app?.kind ?? "chat";
  const projectControls = useMemo(
    () => ({
      boardBackend: params.boardBackend,
      boardItems: params.boardItems,
      pluginDrafts: params.pluginDrafts,
      workerWorkflows: params.workerWorkflows,
    }),
    [
      params.boardBackend,
      params.boardItems,
      params.pluginDrafts,
      params.workerWorkflows,
    ]
  );
  const { installation, retained } = useMemo(
    () => readProjectDraft(imported, activeUi, projectControls),
    [imported, activeUi, projectControls]
  );
  const saveInstallation = useCallback(
    (
      selection: InstallationSelection,
      changes: ProjectControls = {},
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
      // Restore the exact URL draft, including Board and standalone controls
      // outside the encoded project. A later edit retires this one-step undo.
      if (preset) {
        const previous = { app: appPreset, ...projectControls };
        const action: PresetUndo = {
          ...preset,
          app,
          restore: () => {
            setPresetUndo(undefined);
            setInvalidModel(invalidModel);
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
      const committed = setParams({ ...retained, ...changes, app });
      startTransition(async () => {
        setAppPreset(app);
        await committed;
      });
      return true;
    },
    [
      appPreset,
      retained,
      projectControls,
      invalidModel,
      setAppPreset,
      setParams,
    ]
  );
  const current = useMemo(
    () =>
      resolveCreateProject(
        installation ?? startingInstallation,
        activeUi,
        projectControls
      ),
    [installation, activeUi, projectControls]
  );
  const { boardAgent, gatewayId, storage } = current;
  const hostingTarget = current.selection.hosting?.target ?? "vercel";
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
    const parsed = installationSelectionSchema.safeParse(current.selection);
    if (!parsed.success) {
      return {
        resolution: null,
        activeSelection: current.selection,
        installationIssues: parsed.error.issues.map((issue) => issue.message),
      };
    }
    const resolved = resolveInstallationSelection(parsed.data, catalog);
    return {
      resolution: resolved,
      activeSelection: resolved.selection,
      installationIssues: resolved.issues,
    };
  }, [installation, current, catalog]);
  const factoryGateway = catalog.find(
    (item) =>
      item.definition?.kind === "gateway" &&
      catalogItemAddress(item) === gatewayId
  );
  const factoryGatewayDefinition =
    factoryGateway?.definition?.kind === "gateway"
      ? factoryGateway.definition
      : undefined;
  const factoryStorage = useMemo(() => {
    const selection = storage;
    const provider = builtInCatalog.find(
      (item) =>
        item.definition?.kind === "storage" &&
        item.definition.id === selection.source
    );
    const requirements =
      provider?.definition?.envRequirements?.map((requirement) =>
        requirement.options.map((option) => option.join(" + ")).join(" or ")
      ) ?? [];
    return {
      selection,
      title: provider?.title ?? selection.source,
      requirements,
    };
  }, [builtInCatalog, storage]);

  const boardModel =
    invalidModel ??
    boardAgent.model ??
    factoryGatewayDefinition?.defaults.workflows.chat ??
    "";
  const projectChannels = activeSelection?.channels ?? noChannels;
  const update = useCallback(
    (selection: InstallationSelection) => {
      const addresses = new Set([
        selection.gateway,
        selection.sandbox,
        ...selection.tools,
        ...selection.plugins,
        ...(selection.eve ?? []),
      ]);
      const previous = new Set([
        installation?.gateway,
        installation?.sandbox,
        ...(installation?.tools ?? []),
        ...(installation?.plugins ?? []),
        ...(installation?.eve ?? []),
      ]);
      const eveRegistries = { ...selection.eveRegistries };
      const registrySources = selection.registrySources?.map((source) => {
        const owned = (source.selected ?? []).filter((id) => addresses.has(id));
        const loaded = catalogs.find(
          (entry) => entry.source.url === source.url
        );
        const selectable = [
          ...(loaded?.listed ?? []),
          ...(loaded?.eve.map((item) => item.id) ?? []),
        ];
        for (const id of selectable) {
          if (addresses.has(id) && !previous.has(id) && !owned.includes(id)) {
            owned.push(id);
          }
        }
        if (
          source.namespace !== undefined &&
          owned.some((id) => id.startsWith(`${source.namespace}/`))
        ) {
          eveRegistries[source.namespace] = registryItemTemplate(source);
        }
        return { ...source, selected: owned.length ? owned : undefined };
      });
      return saveInstallation({
        ...selection,
        registrySources,
        eveRegistries: Object.keys(eveRegistries).length
          ? eveRegistries
          : selection.eveRegistries,
      });
    },
    [installation, catalogs, saveInstallation]
  );
  const value = useMemo<InstallationContextValue>(
    () => ({
      ui: activeUi,
      channels: projectChannels,
      setChannels: (channels) => {
        if (installation) {
          saveInstallation({ ...installation, channels });
        }
      },
      boardAgent,
      boardModel,
      factoryGateway: {
        id: gatewayId,
        title: factoryGateway?.title ?? gatewayId,
        requirements:
          factoryGatewayDefinition?.envRequirements.map((requirement) =>
            requirement.options.map((option) => option.join(" + ")).join(" or ")
          ) ?? [],
      },
      setFactoryGateway: (gateway) => {
        setInvalidModel(undefined);
        const project = { ...(installation ?? startingInstallation), gateway };
        update(
          boardAgent.model === undefined
            ? project
            : withBoardAgent(project, { ...boardAgent, model: undefined })
        );
      },
      hostingTarget,
      setHostingTarget: (target) => {
        if (target !== hostingTarget) {
          saveInstallation(
            withHostingTarget(installation ?? startingInstallation, target)
          );
        }
      },
      projectHosting: activeSelection?.hosting,
      setWorkflows: (workflows) => {
        if (installation?.app?.kind === "none") {
          saveInstallation({
            ...installation,
            hosting: {
              target: hostingTarget,
              workflows,
              database:
                workflows === "postgres"
                  ? installation.hosting?.database
                  : undefined,
            },
          });
        } else {
          setPresetUndo(undefined);
          void setParams({ workerWorkflows: workflows });
        }
      },
      boardBackend: current.boardBackend,
      requestedPlugins: current.plugins,
      setPlugins: (plugins) => {
        if (!installation) {
          return;
        }
        if ((installation.app?.kind ?? "chat") === activeUi) {
          update({ ...installation, plugins });
          return;
        }
        setPresetUndo(undefined);
        void setParams({
          pluginDrafts: {
            ...projectControls.pluginDrafts,
            [activeUi]: plugins,
          },
        });
      },
      factoryStorage,
      projectAuth: installation?.auth ?? defaultAuthProviders,
      setBoardBackend: (boardBackend) => {
        // An imported Board owns its backend. A shared web draft keeps it
        // in the URL so switching apps preserves Chat's storage selection.
        if (installation?.app?.kind === "board") {
          saveInstallation(
            {
              ...installation,
              app: { ...installation.app, backend: boardBackend },
              storage:
                boardBackend === "managed" ? undefined : installation.storage,
            },
            { boardBackend }
          );
          return;
        }
        setPresetUndo(undefined);
        void setParams({ boardBackend });
      },
      presetUndo: presetUndo?.app === appPreset ? presetUndo : undefined,
      applySetupPreset: (preset) => {
        if (installation) {
          const { selection, changes } = setupPresetChanges(
            installation,
            activeUi,
            preset
          );
          saveInstallation(selection, changes, {
            scope: "setup",
            label: preset.label,
          });
        }
      },
      applyPreset: (id) => {
        saveInstallation(
          applyAgentPreset(installation ?? startingInstallation, id),
          {},
          { scope: "agent", label: agentPresets[id].label }
        );
      },
      applyFactory: () => {
        const project = applyAgentPreset(
          installation ?? startingInstallation,
          "coding"
        );
        if (
          gatewayId === defaultFactoryGateway &&
          project.agent &&
          project.agent.model === undefined
        ) {
          project.agent.model = factoryProject.agent.model;
        }
        if (
          saveInstallation(
            project.app?.kind === "board"
              ? { ...project, plugins: factoryProject.plugins }
              : project,
            {
              boardItems: boardItemsFor(factoryProject.eve),
              pluginDrafts: {
                ...projectControls.pluginDrafts,
                board: factoryProject.plugins,
              },
            },
            { scope: "agent", label: "Factory template" }
          )
        ) {
          setInvalidModel(undefined);
        }
      },
      updateBoardAgent: (options) => {
        if (options.model !== undefined) {
          if (!validBoardModel(options.model)) {
            setPresetUndo(undefined);
            setInvalidModel(options.model);
            return;
          }
          setInvalidModel(undefined);
        }
        saveInstallation(
          withBoardAgent(installation ?? startingInstallation, {
            ...boardAgent,
            ...options,
          }),
          options.capabilities
            ? { boardItems: boardItemsFor(options.capabilities) }
            : {}
        );
      },
      setUi: (ui) => {
        if (activeUi === "board" && !validBoardModel(boardModel)) {
          toast.error("Enter a valid Board model ID before switching apps.");
          return;
        }
        if (ui === "board" && installation) {
          const issue = boardAgentIssue(installation.agent);
          if (issue !== undefined) {
            toast.error(issue);
            return;
          }
          const excluded = (installation.eve ?? []).filter(
            (id) => !supportsBoardItem(id) && !isBundledBoardItem(id)
          );
          if (excluded.length) {
            toast.info("Some agent items are unavailable in Board", {
              description: excluded.join(", "),
            });
          }
        }
        setPresetUndo(undefined);
        void setParams({ ui, tab: "app" });
      },
      catalog,
      externalEveItems,
      listedExternalAddresses,
      externalRegistryUrls,
      registryResults,
      retryRegistries: () => {
        void refreshRegistries();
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
      installationIssues,
      gateways,
      storageProviders,
      installation,
      activeSelection,
      projectControls,
      scenario: params.__previewScenario,
      update,
    }),
    [
      activeUi,
      appPreset,
      presetUndo,
      catalog,
      externalEveItems,
      listedExternalAddresses,
      externalRegistryUrls,
      registryResults,
      refreshRegistries,
      resolution,
      installationIssues,
      gateways,
      storageProviders,
      installation,
      saveInstallation,
      update,
      activeSelection,
      projectControls,
      current.boardBackend,
      current.plugins,
      params.__previewScenario,
      projectChannels,
      hostingTarget,
      gatewayId,
      boardAgent,
      factoryGateway,
      factoryGatewayDefinition,
      boardModel,
      factoryStorage,
      sources,
      setParams,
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
