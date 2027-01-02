import { createCatalog, defaultProviders } from "./create-catalog";
import type { InstallationSelection } from "./installation";
import { selectGateway } from "./project-configuration";
import type { InactiveSettings } from "./project-configuration";
import { registryItemTemplate } from "./registry-source";
import type { RegistrySource } from "./registry-source";

type Source = NonNullable<InstallationSelection["registrySources"]>[number];

const addresses = (
  selection: InstallationSelection,
  inactive: InactiveSettings
) =>
  new Set([
    selection.gateway,
    selection.sandbox,
    ...selection.tools,
    ...selection.plugins,
    ...(selection.eve ?? []),
    inactive.gateway,
    inactive.sandbox,
    ...(inactive.tools ?? []),
    ...(inactive.eve ?? []).map((item) => item.id),
    ...Object.values(inactive.apps ?? {}).flatMap((app) => app?.plugins ?? []),
  ]);

export const registrySelections = (
  selection: InstallationSelection,
  inactive: InactiveSettings,
  source: Source
) => {
  const current = addresses(selection, inactive);
  return (source.selected ?? []).filter((id) => current.has(id));
};

// Retain ownership while a starter can't use an item, even if discovery is offline.
// A catalog listing an already configured manual address doesn't take ownership.
export const trackRegistrySelections = (
  previous: InstallationSelection,
  selection: InstallationSelection,
  inactive: InactiveSettings,
  catalogs: readonly {
    source: RegistrySource;
    listed: readonly string[];
    eve: readonly { id: string }[];
  }[]
) => {
  if (!selection.registrySources) {
    return selection;
  }
  const current = addresses(selection, inactive);
  const active = addresses(selection, {});
  const prior = addresses(previous, {});
  const savedModels = new Set(
    inactive.gatewayModels?.map((item) => item.gateway)
  );
  const eveRegistries = { ...selection.eveRegistries };
  const registrySources = selection.registrySources.map((source) => {
    const owned = new Set(
      (source.selected ?? []).filter(
        (id) => current.has(id) || savedModels.has(id)
      )
    );
    const catalog = catalogs.find((entry) => entry.source.url === source.url);
    if (catalog) {
      for (const id of [
        ...catalog.listed,
        ...catalog.eve.map((item) => item.id),
      ]) {
        if (active.has(id) && !prior.has(id)) {
          owned.add(id);
        }
      }
    }
    if (
      source.namespace !== undefined &&
      [...owned].some((id) => id.startsWith(`${source.namespace}/`))
    ) {
      eveRegistries[source.namespace] = registryItemTemplate(source);
    }
    return { ...source, selected: owned.size ? [...owned] : undefined };
  });
  return {
    ...selection,
    registrySources,
    eveRegistries: Object.keys(eveRegistries).length
      ? eveRegistries
      : selection.eveRegistries,
  };
};

const withoutRemovedItems = (
  inactive: InactiveSettings,
  keep: (id: string) => boolean
): InactiveSettings => {
  const apps = structuredClone(inactive.apps);
  for (const app of Object.values(apps ?? {})) {
    app.plugins = app.plugins.filter(keep);
  }
  const gatewayModels = (inactive.gatewayModels ?? []).filter((item) =>
    keep(item.gateway)
  );
  const eve = (inactive.eve ?? []).filter((item) => keep(item.id));
  return {
    ...inactive,
    apps,
    gateway:
      inactive.gateway !== undefined && keep(inactive.gateway)
        ? inactive.gateway
        : undefined,
    gatewayModels: gatewayModels.length ? gatewayModels : undefined,
    sandbox:
      inactive.sandbox !== undefined && keep(inactive.sandbox)
        ? inactive.sandbox
        : undefined,
    tools: inactive.tools?.filter(keep),
    eve: eve.length ? eve : undefined,
  };
};

const remainingMappings = (
  current: InstallationSelection,
  source: Source,
  inactive: InactiveSettings,
  keep: (id: string) => boolean
) => {
  const items = [
    ...(current.eve ?? []),
    ...(inactive.eve ?? []).map((item) => item.id),
  ];
  const mappings = Object.entries(current.eveRegistries ?? {}).filter(
    ([scope]) =>
      scope !== source.namespace ||
      items.some((id) => keep(id) && id.startsWith(`${scope}/`))
  );
  return mappings.length ? Object.fromEntries(mappings) : undefined;
};

export const removeRegistry = (
  current: InstallationSelection,
  source: Source,
  inactive: InactiveSettings = {}
) => {
  const remaining = (current.registrySources ?? []).filter(
    (item) => item.url !== source.url
  );
  const removed = new Set(source.selected);
  for (const other of remaining) {
    for (const id of other.selected ?? []) {
      removed.delete(id);
    }
  }
  const keep = (id: string) => !removed.has(id);
  const gateway = current.gateway ?? inactive.gateway;
  const resetGateway = gateway !== undefined && removed.has(gateway);
  // Restore the default gateway's model choices even if the web app is parked.
  const restored = resetGateway
    ? selectGateway(
        { ...current, gateway },
        createCatalog.gateway.defaultValue,
        inactive
      )
    : { selection: current, inactive };
  return {
    selection: {
      ...current,
      app: restored.selection.app,
      agent: restored.selection.agent,
      gateway:
        current.gateway === undefined ? undefined : restored.selection.gateway,
      sandbox:
        current.sandbox !== undefined && removed.has(current.sandbox)
          ? defaultProviders(current).sandbox
          : current.sandbox,
      tools: current.tools.filter(keep),
      plugins: current.plugins.filter(keep),
      eve: current.eve?.filter(keep),
      eveRegistries: remainingMappings(current, source, inactive, keep),
      registrySources: remaining.length ? remaining : undefined,
    },
    inactive: withoutRemovedItems(restored.inactive, keep),
    resetGateway,
  };
};
