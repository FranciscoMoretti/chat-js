"use client";

import { resolveAgentCapabilities } from "../../../../packages/registry/agent-capabilities";
import { projectChannelIds } from "../../../../packages/registry/project-channels";
import { createCatalog } from "../../../../packages/registry/create-catalog";

import {
  defaultAgentConfiguration,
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
  boardCapabilities,
  boardRequiredCapabilities,
} from "../create-board-agent";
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

export const boardCatalogItems = (
  data: readonly EveCatalogItem[],
  selected: readonly string[]
) => {
  const boardItems = new Map(
    data
      .filter((item) => item.requiresChatJS !== true)
      .map((item) => [item.id, item])
  );
  const bundled = new Set<string>(
    boardRequiredCapabilities.map(({ id }) => id)
  );
  for (const capability of [
    ...boardCapabilities,
    ...boardRequiredCapabilities,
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
      source: included ? "Board" : (current?.source ?? fallback.source),
      docs:
        current?.docs ?? (included ? "https://eve.dev/docs" : fallback.docs),
    });
  }
  for (const id of selected) {
    if (!boardItems.has(id)) {
      boardItems.set(id, selectedCapability(id));
    }
  }
  return [...boardItems.values()];
};

export const useCatalogChoices = () => {
  const {
    ui,
    channels,
    setChannels,
    externalEveItems,
    externalRegistryUrls,
    listedExternalAddresses,
    registryResults,
    installation,
    resolution,
    update,
    catalog,
    boardAgent,
    updateBoardAgent,
  } = useInstallation();
  const board = ui === "board";
  const selected = board
    ? boardAgent.capabilities
    : (installation?.[createCatalog.eveItem.target] ?? []);
  const capabilities = resolveAgentCapabilities(ui, installation ?? {});
  const enabled = [
    ...new Set([
      ...selected,
      ...channels.map((id) => `channel/${id}`),
      ...capabilities.selected,
      ...capabilities.required,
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
      updateBoardAgent({ capabilities: selection });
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
    catalog,
    enabled,
    selected,
    selectedAppTools,
    selectedAppPlugins,
    externalEveItems,
    externalRegistryUrls,
    unavailable,
    installation,
    update,
    selectedCount,
    toggle,
  };
};
