"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useMemo,
  useOptimistic,
} from "react";
import { toast } from "sonner";
import { useSearchParams } from "next/navigation";
import useSWR, { mutate as refreshRegistryCache } from "swr";
import type { ReactNode } from "react";
import {
  parseAsArrayOf,
  parseAsString,
  parseAsStringLiteral,
  parseAsBoolean,
  useQueryStates,
} from "nuqs";
import {
  defaultFactoryModel,
  encodeFactoryAgent,
  readFactoryAgent,
  validFactoryModel,
  supportsFactoryItem,
  isBundledFactoryItem,
} from "../create-factory-agent";
import type { FactoryAgentDraft } from "../create-factory-agent";
import {
  appInterfaces,
  defaultFactoryBoardBackend,
  defaultFactoryGateway,
  defaultFactoryHosting,
  factoryHostingOptions,
  factoryBoardBackends,
  factoryInstallation,
} from "../create-interfaces";
import type {
  AppInterface,
  FactoryBoardBackend,
  FactoryHosting,
} from "../create-interfaces";
import {
  agentOnlySelection,
  readInstallationSelection,
  startingInstallation,
} from "../create-model";
import type { CreateProvider } from "../create-model";
import { resolveInstallationSelection } from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import {
  authProviders,
  authSelectionSchema,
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

import { projectChannelIds } from "../../../../packages/registry/project-channels";

type ProjectChannel = (typeof projectChannelIds)[number];

type InstallationContextValue = Readonly<{
  ui: AppInterface;
  channels: readonly ProjectChannel[];
  setChannels: (channels: ProjectChannel[]) => void;
  factoryAgent: Readonly<FactoryAgentDraft>;
  factoryModel: string;
  factoryGateway: Readonly<{
    id: string;
    title: string;
    requirements: readonly string[];
  }>;
  setFactoryGateway: (id: string) => void;
  boardBackend: FactoryBoardBackend;
  boardHosting: FactoryHosting;
  setBoardHosting: (hosting: FactoryHosting) => void;
  boardSearch: boolean;
  setBoardSearch: (enabled: boolean) => void;
  factoryStorage: Readonly<{
    selection: NonNullable<InstallationSelection["storage"]>;
    title: string;
    requirements: readonly string[];
    issues: readonly string[];
  }>;
  boardAuth: NonNullable<InstallationSelection["auth"]>;
  setBoardAuth: (auth: NonNullable<InstallationSelection["auth"]>) => void;
  setBoardBackend: (backend: FactoryBoardBackend) => void;
  updateFactoryAgent: (options: Readonly<Partial<FactoryAgentDraft>>) => void;
  setUi: (ui: AppInterface) => void;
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
  resolution: ReturnType<typeof resolveInstallationSelection> | null;
  gateways: readonly CreateProvider[];
  storageProviders: readonly CreateProvider[];
  installation: InstallationSelection | null;
  scenario: "ready" | "mutation-error";
  update: (selection: InstallationSelection) => boolean;
}>;
const InstallationContext = createContext<InstallationContextValue | null>(
  null
);

const isSharedChannel = (id: string) =>
  id.startsWith("channel/") && supportsFactoryItem(id);

const transferredCapabilities = (
  from: AppInterface,
  to: AppInterface,
  chat: string[],
  board: string[]
) => {
  if (from === to || from === "none" || to === "none") {
    return null;
  }
  const source = from === "board" ? board : chat;
  const target = to === "board" ? board : chat;
  const previous = target.filter(isSharedChannel);
  const channels = source.filter(isSharedChannel);
  if (
    previous.length === channels.length &&
    channels.every((id) => previous.includes(id))
  ) {
    return null;
  }
  return [...target.filter((id) => !isSharedChannel(id)), ...channels];
};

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
    ui: parseAsStringLiteral(appInterfaces),
    channels: parseAsArrayOf(parseAsStringLiteral(projectChannelIds)),
    factoryAgent: parseAsString,
    boardAuth: parseAsArrayOf(parseAsStringLiteral(authProviders)).withDefault(
      defaultAuthProviders
    ),
    boardGateway: parseAsStringLiteral(
      gateways.map(({ id }) => id)
    ).withDefault(defaultFactoryGateway),
    boardSearch: parseAsBoolean.withDefault(true),
    boardHosting: parseAsStringLiteral(factoryHostingOptions).withDefault(
      defaultFactoryHosting
    ),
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
  const [boardPreset, setBoardPreset] = useOptimistic(
    search.get("factoryAgent")
  );
  const saveFactoryAgent = useCallback(
    (
      agent: FactoryAgentDraft,
      changes: { ui?: AppInterface; tab?: "app" } = {}
    ) => {
      const preset = encodeFactoryAgent(agent);
      const committed = setParams({ ...changes, factoryAgent: preset });
      startTransition(async () => {
        setBoardPreset(preset);
        await committed;
      });
    },
    [setBoardPreset, setParams]
  );
  const saveInstallation = useCallback(
    (
      selection: InstallationSelection,
      changes: Readonly<{
        ui?: AppInterface;
        tab?: "app";
        channels?: ProjectChannel[] | null;
      }> = {}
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
      startTransition(async () => {
        setAppPreset(app);
        await setParams({ ...changes, app });
      });
      return true;
    },
    [setAppPreset, setParams]
  );
  const savedSelection = useMemo(() => {
    const query = new URLSearchParams();
    if (appPreset !== null) {
      query.set("app", appPreset);
    }
    return readInstallationSelection(query, gateways, storageProviders);
  }, [appPreset, gateways, storageProviders]);
  const activeUi =
    params.ui ?? (savedSelection?.app?.kind === "none" ? "none" : "chat");
  // The active UI selects the product. Restore web defaults when editing a shared
  // standalone preset so web commands are valid even during a pending URL update.
  const installation = useMemo(() => {
    if (savedSelection?.app?.kind !== "none" || activeUi === "none") {
      return savedSelection;
    }
    const { agent, eve, eveRegistries, registrySources, channels } =
      savedSelection;
    return {
      ...startingInstallation,
      agent,
      eve,
      eveRegistries,
      registrySources,
      channels,
    };
  }, [savedSelection, activeUi]);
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
  const resolution = useMemo(
    () =>
      installation === null
        ? null
        : resolveInstallationSelection(installation, catalog),
    [installation, catalog]
  );
  const factoryAgent = useMemo(
    () => readFactoryAgent(boardPreset),
    [boardPreset]
  );
  const factoryGateway = catalog.find(
    (item) =>
      item.definition?.kind === "gateway" &&
      item.definition.id === params.boardGateway
  );
  const factoryGatewayDefinition =
    factoryGateway?.definition?.kind === "gateway"
      ? factoryGateway.definition
      : undefined;
  const factoryStorage = useMemo(() => {
    const storage =
      params.boardHosting === "self-hosted" && appPreset === null
        ? undefined
        : (installation ?? startingInstallation).storage;
    const selection = storage ?? { source: "memory", options: {} };
    const provider = builtInCatalog.find(
      (item) =>
        item.definition?.kind === "storage" &&
        item.definition.id === selection.source
    );
    const requirements =
      provider?.definition?.envRequirements?.map((requirement) =>
        requirement.options.map((option) => option.join(" + ")).join(" or ")
      ) ?? [];
    const { issues } = resolveInstallationSelection(
      factoryInstallation({
        gateway: params.boardGateway,
        storage: selection,
        search: false,
      }),
      builtInCatalog
    );
    return {
      selection,
      title:
        params.boardHosting === "self-hosted" && selection.source === "memory"
          ? "Private disk"
          : (provider?.title ?? selection.source),
      requirements,
      issues: issues.map((issue) => `File storage: ${issue}`),
    };
  }, [
    appPreset,
    builtInCatalog,
    installation,
    params.boardGateway,
    params.boardHosting,
  ]);

  const factoryModel =
    factoryAgent.model ??
    (params.boardGateway === defaultFactoryGateway
      ? defaultFactoryModel
      : (factoryGatewayDefinition?.defaults.workflows.chat ?? ""));
  const projectChannels =
    installation?.channels ?? params.channels ?? noChannels;
  const value = useMemo<InstallationContextValue>(
    () => ({
      ui: activeUi,
      channels: projectChannels,
      setChannels: (channels) => {
        if (params.ui === "board" && appPreset === null) {
          void setParams({ channels });
          return;
        }
        if (installation) {
          saveInstallation(
            {
              ...installation,
              channels,
            },
            { channels }
          );
        }
      },
      factoryAgent,
      factoryModel,
      factoryGateway: {
        id: params.boardGateway,
        title: factoryGateway?.title ?? params.boardGateway,
        requirements:
          factoryGatewayDefinition?.envRequirements.map((requirement) =>
            requirement.options.map((option) => option.join(" + ")).join(" or ")
          ) ?? [],
      },
      setFactoryGateway: (boardGateway) => {
        void setParams((current) => ({
          boardGateway,
          factoryAgent: encodeFactoryAgent({
            ...readFactoryAgent(current.factoryAgent),
            model: undefined,
          }),
        }));
      },
      boardHosting: params.boardHosting,
      setBoardHosting: (boardHosting) => {
        void setParams({
          boardHosting,
          ...(boardHosting === "self-hosted" && { boardBackend: "postgres" }),
        });
      },
      boardBackend:
        params.boardHosting === "self-hosted"
          ? "postgres"
          : params.boardBackend,
      boardSearch: params.boardSearch,
      setBoardSearch: (boardSearch) => {
        void setParams({ boardSearch });
      },
      factoryStorage,
      boardAuth:
        authSelectionSchema.safeParse(params.boardAuth).data ??
        defaultAuthProviders,
      setBoardAuth: (boardAuth) => {
        void setParams({ boardAuth });
      },
      setBoardBackend: (boardBackend) => {
        void setParams({ boardBackend });
      },
      updateFactoryAgent: (options) => {
        saveFactoryAgent({ ...factoryAgent, ...options });
      },
      setUi: (ui) => {
        if (params.ui === "board" && ui === "none") {
          const board = factoryInstallation({
            gateway: params.boardGateway,
            agent: {
              ...factoryAgent,
              model: validFactoryModel(factoryModel) ? factoryModel : undefined,
            },
          });
          const project = agentOnlySelection(
            {
              ...installation,
              ...board,
              eve: [
                ...(board.eve ?? []),
                ...(installation?.eve ?? []).filter(
                  (id) => !supportsFactoryItem(id)
                ),
              ],
            },
            projectChannels
          );
          saveInstallation(project, { ui, tab: "app" });
          return;
        }
        if (activeUi === "none" && ui === "board" && installation) {
          const { agent } = installation;
          const capabilities = installation.eve ?? factoryAgent.capabilities;
          const excluded = capabilities.filter(
            (id) => !supportsFactoryItem(id) && !isBundledFactoryItem(id)
          );
          if (excluded.length) {
            toast.info("Some agent items are unavailable in Board", {
              description: excluded.join(", "),
            });
          }
          saveFactoryAgent(
            {
              model: agent?.model,
              reasoning: agent?.reasoning ?? "provider-default",
              capabilities: capabilities.filter(supportsFactoryItem),
            },
            { ui, tab: "app" }
          );
          return;
        }
        const capabilities = transferredCapabilities(
          activeUi,
          ui,
          installation?.eve ?? [],
          factoryAgent.capabilities
        );
        if (installation && capabilities) {
          const changes = { ui, tab: "app" } as const;
          if (ui === "board") {
            saveFactoryAgent({ ...factoryAgent, capabilities }, changes);
          } else {
            saveInstallation({ ...installation, eve: capabilities }, changes);
          }
          return;
        }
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
      gateways,
      storageProviders,
      installation,
      scenario: params.__previewScenario,
      update: (selection) => {
        const addresses = new Set([
          ...selection.tools,
          ...selection.plugins,
          ...(selection.eve ?? []),
        ]);
        const previous = new Set([
          ...(installation?.tools ?? []),
          ...(installation?.plugins ?? []),
          ...(installation?.eve ?? []),
        ]);
        const eveRegistries = { ...selection.eveRegistries };
        const registrySources = selection.registrySources?.map((source) => {
          const owned = (source.selected ?? []).filter((id) =>
            addresses.has(id)
          );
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
    }),
    [
      activeUi,
      appPreset,
      catalog,
      externalEveItems,
      listedExternalAddresses,
      externalRegistryUrls,
      registryResults,
      refreshRegistries,
      resolution,
      gateways,
      storageProviders,
      installation,
      saveInstallation,
      saveFactoryAgent,
      params.__previewScenario,
      params.ui,
      projectChannels,
      params.boardBackend,
      params.boardHosting,
      params.boardSearch,
      params.boardAuth,
      params.boardGateway,
      factoryAgent,
      factoryGateway,
      factoryGatewayDefinition,
      factoryModel,
      factoryStorage,
      sources,
      setParams,
      catalogs,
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
