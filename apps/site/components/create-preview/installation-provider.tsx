"use client";

import { createContext, useContext, useMemo } from "react";
import useSWR, { mutate as refreshRegistryCache } from "swr";
import type { ReactNode } from "react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import {
  readInstallationSelection,
  encodeInstallationQuery,
} from "../create-model";
import type { CreateProvider } from "../create-model";
import { resolveInstallationSelection } from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import { registryItemTemplate } from "../../../../packages/registry/registry-source";
import type { RegistrySource } from "../../../../packages/registry/registry-source";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import type { ExternalRegistryCatalog } from "../../lib/external-registry";
import { loadRegistrySources, registryDiscoveryUrl } from "./registry-sources";
import type { RegistrySourcesResult } from "./registry-sources";

type InstallationContextValue = Readonly<{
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
    // Test-only fault injection; never included in shared or installation URLs.
    __previewScenario: parseAsStringLiteral([
      "ready",
      "mutation-error",
    ]).withDefault("ready"),
  });
  const installation = useMemo(() => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== null) {
        query.set(key, value);
      }
    }
    return readInstallationSelection(query, gateways, storageProviders);
  }, [params, gateways, storageProviders]);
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
      installation ? resolveInstallationSelection(installation, catalog) : null,
    [installation, catalog]
  );
  const value = useMemo<InstallationContextValue>(
    () => ({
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
        void setParams(
          encodeInstallationQuery({ ...installation, registrySources })
        );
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
        void setParams(
          encodeInstallationQuery({
            ...selection,
            registrySources,
            eveRegistries: Object.keys(eveRegistries).length
              ? eveRegistries
              : selection.eveRegistries,
          })
        );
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
      params.__previewScenario,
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
