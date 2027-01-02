"use client";

import useSWR from "swr";
import {
  applications,
  pluginIssue,
} from "../../../../packages/registry/applications";
import { portableChatjsCapabilities } from "../../../../packages/registry/chatjs-capabilities";
import { channelDirectory } from "./integration-catalog";
import {
  capabilityPolicy,
  presetChoices,
  resolveAgentCapabilities,
} from "../../../../packages/registry/agent-capabilities";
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

import type { Application } from "../../../../packages/registry/define-application";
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

const applicationCatalog = (
  app: Application,
  data: readonly EveCatalogItem[]
) => {
  const items = new Map(
    data
      .filter((item) => app.registryTools || item.requiresChatJS !== true)
      .map((item) => [item.id, item])
  );
  const bundled = new Set(app.required.map((item) => item.id));
  for (const capability of [...app.optional, ...app.required]) {
    const current = items.get(capability.id);
    const fallback = selectedCapability(capability.id);
    const included = bundled.has(capability.id);
    items.set(capability.id, {
      ...fallback,
      ...current,
      id: capability.id,
      category: capability.id.split("/")[0],
      title: current?.title ?? capability.title,
      description: current?.description ?? capability.description,
      source: included ? app.label : (current?.source ?? fallback.source),
      docs:
        current?.docs ?? (included ? "https://eve.dev/docs" : fallback.docs),
    });
  }
  return [...items.values()];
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
  } = useInstallation();
  const policy = capabilityPolicy(ui);
  const descriptor: Application = applications[ui];
  const selected = installation?.[createCatalog.eveItem.target] ?? [];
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
  const appTools = catalog.filter(({ address, definition, name }) => {
    if (address === undefined) {
      return (
        descriptor.registryTools &&
        definition?.kind === "tool" &&
        definition.agentCategory !== undefined &&
        (definition.native === undefined ||
          selectedAppTools.includes(definition.id)) &&
        !selected.includes(`@chatjs/${name}`)
      );
    }
    if (
      !listedExternalAddresses.has(address) &&
      !selectedAppAddresses.has(address)
    ) {
      return false;
    }
    if (definition?.kind === "plugin") {
      return (
        selectedAppAddresses.has(address) ||
        pluginIssue(descriptor, definition) === undefined
      );
    }
    return descriptor.registryTools && definition?.kind === "tool";
  });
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
    installation === null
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
      eve: selection.filter(
        (item) =>
          policy.dependencyIssue(item, selection, channels) === undefined
      ),
    });
  };
  return {
    appTools,
    policy,
    registryTools: applications[ui].registryTools,
    descriptor,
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
  const { ui, installation, channels, externalEveItems, catalog, resolution } =
    useInstallation();
  const { data, error, isLoading, mutate } = useSWR<EveCatalogItem[], Error>(
    resolution?.infrastructure.channelOnly === true ? null : "/api/eve-catalog",
    fetchCatalog,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );
  const selected = installation?.eve ?? [];
  const { native } = resolveAgentCapabilities(ui, { eve: selected });
  // Imported adapters must stay visible for removal even when the CLI rejects them.
  const projectIds = channels.map((name) => `channel/${name}`);
  const channelIds = new Set([...projectIds, ...selected]);
  const setupIds = new Set([...projectIds, ...native]);
  const app: Application = applications[ui];
  const providers = applicationCatalog(
    app,
    app.registries ? (data ?? []) : [...(data ?? []), ...externalEveItems]
  );
  const items = [
    ...providers,
    ...presetChoices
      .filter((module) => !providers.some((item) => item.id === module.id))
      .map(({ id, title, description }) => ({
        ...selectedCapability(id),
        title,
        description,
        category: id.split("/")[0],
      })),
    ...portableChatjsCapabilities(catalog),
  ];
  const directory = channelDirectory(items, channelIds);
  const selectedChannels = directory.filter((item) => channelIds.has(item.id));
  const integrations = [
    ...selectedChannels.filter((item) => setupIds.has(item.id)),
    ...items.filter(
      (item) => item.category !== "channel" && setupIds.has(item.id)
    ),
  ];
  return {
    items,
    directory,
    selectedChannels,
    // Only native EVE installs generate a setup file, including unlisted addresses.
    hasEveSetup: native.length > 0,
    integrations,
    error,
    isLoading,
    mutate,
  };
};
