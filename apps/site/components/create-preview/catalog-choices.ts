"use client";

import useSWR from "swr";
import { portableChatjsCapabilities } from "../../../../packages/registry/chatjs-capabilities";
import { channelDirectory } from "./integration-catalog";
import { projectChannelIds } from "../../../../packages/registry/project-channels";
import { createCatalog } from "../../../../packages/registry/create-catalog";

import {
  defaultAgentConfiguration,
  enabledEveDefaultTools,
  eveDefaultToolIds,
} from "../../../../packages/registry/agent-configuration";

import { catalogItemAddress } from "../../../../packages/registry/installation-catalog";

import {
  eveCatalogItemsSchema,
  selectedCapability,
} from "../../../../packages/registry/eve-catalog";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";

import { useInstallation } from "./installation-provider";

import {
  factoryCapabilities,
  factoryRequiredCapabilities,
} from "../create-factory-agent";
import {
  registryDiscoveryUrl,
  unavailableRegistryItems,
} from "./registry-sources";

export const fetchCatalog = async (url: string): Promise<EveCatalogItem[]> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      "EVE’s catalog could not be loaded. Your selections are preserved."
    );
  }
  return eveCatalogItemsSchema.parse(await response.json());
};

const boardCatalogItems = (data: readonly EveCatalogItem[]) => {
  const boardItems = new Map(
    data
      .filter((item) => item.requiresChatJS !== true)
      .map((item) => [item.id, item])
  );
  const bundled = new Set(factoryRequiredCapabilities.map(({ id }) => id));
  for (const capability of [
    ...factoryCapabilities,
    ...factoryRequiredCapabilities,
  ]) {
    const current = boardItems.get(capability.id);
    const fallback = selectedCapability(capability.id);
    const included = bundled.has(capability.id);
    boardItems.set(capability.id, {
      ...fallback,
      ...current,
      id: capability.id,
      category: capability.id.split("/")[0],
      title: current?.title ?? capability.title,
      description: current?.description ?? capability.description,
      source: included ? "Factory" : (current?.source ?? fallback.source),
      docs:
        current?.docs ?? (included ? "https://eve.dev/docs" : fallback.docs),
    });
  }
  return [...boardItems.values()];
};

export const useCatalogChoices = () => {
  const {
    ui,
    channels,
    setChannels,
    externalRegistryUrls,
    listedExternalAddresses,
    registryResults,
    installation,
    resolution,
    update,
    catalog,
    factoryAgent,
    updateFactoryAgent,
  } = useInstallation();
  const board = ui === "board";
  const selected = board
    ? factoryAgent.capabilities
    : (installation?.[createCatalog.eveItem.target] ?? []);
  const enabled = [
    ...new Set([
      ...selected,
      ...channels.map((id) => `channel/${id}`),
      ...(board
        ? factoryRequiredCapabilities.map(({ id }) => id)
        : enabledEveDefaultTools(installation?.agent)),
    ]),
  ];
  const selectedAppTools =
    resolution?.selection.tools ?? installation?.tools ?? [];
  const selectedAppPlugins =
    resolution?.selection.plugins ?? installation?.plugins ?? [];
  const selectedAppAddresses = new Set([
    ...selectedAppTools,
    ...selectedAppPlugins,
  ]);
  const appTools =
    board || ui === "none"
      ? []
      : catalog.filter((item) =>
          item.address === undefined
            ? item.definition?.kind === "tool" &&
              item.definition.agentCategory !== undefined &&
              !selected.includes(`@chatjs/${item.name}`)
            : (listedExternalAddresses.has(item.address) ||
                selectedAppAddresses.has(item.address)) &&
              (item.definition?.kind === "tool" ||
                item.definition?.kind === "plugin")
        );
  const isAppItemSelected = (item: (typeof appTools)[number]) =>
    (item.definition?.kind === "plugin"
      ? selectedAppPlugins
      : selectedAppTools
    ).includes(catalogItemAddress(item));
  const pendingRegistries = new Set(
    installation?.registrySources
      ?.filter(
        (source) =>
          registryResults?.[registryDiscoveryUrl(source)] === undefined
      )
      .map((source) => source.url)
  );
  const unavailable =
    installation === null || board
      ? []
      : unavailableRegistryItems(
          installation,
          catalog,
          externalRegistryUrls
        ).filter((item) => !pendingRegistries.has(item.registryUrl));
  const selectedCount =
    enabled.length +
    appTools.filter((item) => isAppItemSelected(item)).length +
    unavailable.length;
  const toggle = (id: string, checked: boolean) => {
    const channel = projectChannelIds.find((name) => `channel/${name}` === id);
    if (channel) {
      setChannels(
        checked
          ? [...new Set([...channels, channel])]
          : channels.filter((name) => name !== channel)
      );
      return;
    }
    const selection = checked
      ? [...selected, id]
      : selected.filter((item) => item !== id);
    if (board) {
      updateFactoryAgent({ capabilities: selection });
      return;
    }
    if (!installation) {
      return;
    }
    const defaultTool = eveDefaultToolIds.find((tool) => tool === id);
    const agent = installation.agent ?? defaultAgentConfiguration;
    if (defaultTool !== undefined) {
      const disabled = (agent.disabledDefaultTools ?? []).filter(
        (tool) => tool !== defaultTool
      );
      if (!checked && agent.defaultTools) {
        disabled.push(defaultTool);
      }
      update({
        ...installation,
        agent: {
          ...agent,
          disabledDefaultTools: disabled.length ? disabled : undefined,
        },
        eve:
          checked && !agent.defaultTools
            ? [...selected, id]
            : selected.filter((item) => item !== id),
      });
      return;
    }
    update({
      ...installation,
      eve: selection,
    });
  };
  return {
    appTools,
    board,
    enabled,
    selected,
    selectedAppTools,
    selectedAppPlugins,
    externalRegistryUrls,
    unavailable,
    installation,
    update,
    selectedCount,
    toggle,
  };
};

// Share one catalog snapshot across Agent, the App summary and setup checklists.
export const useIntegrationCatalog = () => {
  const {
    ui,
    installation,
    factoryAgent,
    channels,
    externalEveItems,
    catalog,
  } = useInstallation();
  const { data, error, isLoading, mutate } = useSWR<EveCatalogItem[], Error>(
    "/api/eve-catalog",
    fetchCatalog,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );
  const selected =
    ui === "board" ? factoryAgent.capabilities : (installation?.eve ?? []);
  const ids = new Set([
    ...channels.map((name) => `channel/${name}`),
    ...selected,
  ]);
  const providers =
    ui === "board"
      ? boardCatalogItems(data ?? [])
      : [...(data ?? []), ...externalEveItems];
  const items = [...providers, ...portableChatjsCapabilities(catalog)];
  const directory = channelDirectory(items, ids);
  const selectedChannels = directory.filter((item) => ids.has(item.id));
  const integrations = [
    ...selectedChannels,
    ...items.filter((item) => item.category !== "channel" && ids.has(item.id)),
  ];
  return {
    items,
    directory,
    selectedChannels,
    // The CLI writes a setup file for every EVE selection, even an unlisted address.
    hasEveSetup: selected.length > 0,
    integrations,
    error,
    isLoading,
    mutate,
  };
};
