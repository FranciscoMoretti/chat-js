"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useMemo,
  useOptimistic,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import useSWR, { mutate as refreshRegistryCache } from "swr";
import type { ReactNode } from "react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import {
  defaultFactoryAgent,
  defaultFactoryModel,
  validFactoryModel,
} from "../create-factory-agent";
import type { FactoryAgentDraft } from "../create-factory-agent";
import { appInterfaces, defaultFactoryGateway } from "../create-interfaces";
import type { AppInterface, FactoryBoardBackend } from "../create-interfaces";
import type { CreateProvider } from "../create-model";
import { resolveInstallationSelection } from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import { defaultAuthProviders } from "../../../../packages/registry/installation";
import { readCreateDrafts, resolveBoardDraft } from "../create-drafts";
import type { BoardDraft } from "../create-drafts";
import { encodeAppPreset } from "../../../../packages/registry/app-preset";
import { registryItemTemplate } from "../../../../packages/registry/registry-source";
import type { RegistrySource } from "../../../../packages/registry/registry-source";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import type { ExternalRegistryCatalog } from "../../lib/external-registry";
import { loadRegistrySources, registryDiscoveryUrl } from "./registry-sources";
import type { RegistrySourcesResult } from "./registry-sources";

type InstallationContextValue = Readonly<{
  ui: AppInterface;
  factoryAgent: Readonly<FactoryAgentDraft>;
  factoryModel: string;
  factoryGateway: Readonly<{
    id: string;
    title: string;
    requirements: readonly string[];
  }>;
  setFactoryGateway: (id: string) => void;
  boardBackend: FactoryBoardBackend;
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
  resolvedApp: InstallationSelection | null;
  shareSelection: InstallationSelection | null;
  gateways: readonly CreateProvider[];
  storageProviders: readonly CreateProvider[];
  installation: InstallationSelection | null;
  scenario: "ready" | "mutation-error";
  update: (selection: InstallationSelection) => void;
}>;
const InstallationContext = createContext<InstallationContextValue | null>(
  null
);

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
    board: parseAsString,
    ui: parseAsStringLiteral(appInterfaces),
    // Test-only fault injection; never included in shared or installation URLs.
    __previewScenario: parseAsStringLiteral([
      "ready",
      "mutation-error",
    ]).withDefault("ready"),
  });
  // Keep the controls responsive while creating the shareable URL. Read the
  // committed preset from the router so a completed write cannot leave the UI
  // showing the previous selection.
  const query = useSearchParams();
  const [appPreset, setAppPreset] = useOptimistic(query.get("app"));
  const [boardPreset, setBoardPreset] = useOptimistic(query.get("board"));
  const [invalidModel, setInvalidModel] = useState<string>();
  const { board, chat, inferredApp } = useMemo(() => {
    const draftQuery = new URLSearchParams(query);
    if (appPreset !== null) {
      draftQuery.set("app", appPreset);
    }
    if (boardPreset !== null) {
      draftQuery.set("board", boardPreset);
    }
    return readCreateDrafts(draftQuery, gateways, storageProviders);
  }, [query, appPreset, boardPreset, gateways, storageProviders]);
  const ui = params.ui ?? inferredApp;
  const installation = ui === "board" ? board : chat;
  const saveBoard = useCallback(
    (draft: BoardDraft) => {
      const preset = encodeAppPreset(draft);
      startTransition(async () => {
        setBoardPreset(preset);
        await setParams({ board: preset });
      });
    },
    [setBoardPreset, setParams]
  );
  const saveInstallation = useCallback(
    (selection: InstallationSelection) => {
      if (selection.app?.kind === "board") {
        saveBoard({ ...selection, app: selection.app });
        return;
      }
      const preset = encodeAppPreset(selection);
      startTransition(async () => {
        setAppPreset(preset);
        await setParams({ app: preset });
      });
    },
    [saveBoard, setAppPreset, setParams]
  );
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
  const resolution = useMemo(() => {
    const selection = ui === "board" ? resolveBoardDraft(board) : chat;
    return selection === null
      ? null
      : resolveInstallationSelection(selection, catalog);
  }, [board, chat, ui, catalog]);
  const factoryAgent = board.app.agent ?? defaultFactoryAgent;
  const gateway = board.gateway ?? defaultFactoryGateway;
  const factoryGateway = catalog.find(
    (item) =>
      item.definition?.kind === "gateway" && item.definition.id === gateway
  );
  const factoryGatewayDefinition =
    factoryGateway?.definition?.kind === "gateway"
      ? factoryGateway.definition
      : undefined;
  const factoryStorage = useMemo(() => {
    const { storage } = board;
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
      { ...board, storage: selection, plugins: [], tools: [] },
      builtInCatalog
    );
    return {
      selection,
      title: provider?.title ?? selection.source,
      requirements,
      issues: issues.map((issue) => `File storage: ${issue}`),
    };
  }, [builtInCatalog, board]);

  const value = useMemo<InstallationContextValue>(
    () => ({
      ui,
      factoryAgent,
      factoryModel:
        invalidModel ??
        factoryAgent.model ??
        (gateway === defaultFactoryGateway
          ? defaultFactoryModel
          : (factoryGatewayDefinition?.defaults.workflows.chat ?? "")),
      factoryGateway: {
        id: gateway,
        title: factoryGateway?.title ?? gateway,
        requirements:
          factoryGatewayDefinition?.envRequirements.map((requirement) =>
            requirement.options.map((option) => option.join(" + ")).join(" or ")
          ) ?? [],
      },
      setFactoryGateway: (source) => {
        setInvalidModel(undefined);
        saveBoard({
          ...board,
          gateway: source,
          app: { ...board.app, agent: { ...factoryAgent, model: undefined } },
        });
      },
      boardBackend: board.app.backend,
      factoryStorage,
      boardAuth: board.auth ?? defaultAuthProviders,
      setBoardAuth: (auth) => {
        saveBoard({ ...board, auth });
      },
      setBoardBackend: (backend) => {
        saveBoard({ ...board, app: { ...board.app, backend } });
      },
      updateFactoryAgent: (options) => {
        if (options.model !== undefined) {
          if (!validFactoryModel(options.model)) {
            setInvalidModel(options.model);
            return;
          }
          setInvalidModel(undefined);
        }
        saveBoard({
          ...board,
          app: { ...board.app, agent: { ...factoryAgent, ...options } },
        });
      },
      setUi: (next) => {
        void setParams({
          ui: next,
          ...(ui === "board" && next === "chat"
            ? { board: encodeAppPreset(board) }
            : {}),
        });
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
      resolvedApp:
        ui === "board" && invalidModel !== undefined
          ? null
          : (resolution?.selection ?? null),
      // Keep the chosen roots editable on re-open. The resolver expands their
      // dependencies again when the catalog is available.
      shareSelection:
        ui === "board" && invalidModel !== undefined
          ? null
          : (resolution?.requested ?? null),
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
        saveInstallation({
          ...selection,
          registrySources,
          eveRegistries: Object.keys(eveRegistries).length
            ? eveRegistries
            : selection.eveRegistries,
        });
      },
    }),
    [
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
      params.__previewScenario,
      ui,
      board,
      saveBoard,
      gateway,
      invalidModel,
      factoryAgent,
      factoryGateway,
      factoryGatewayDefinition,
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
