import { dependencyBatches } from "../../../registry/installation-graph";
import { applications } from "../../../registry/applications";
import type { Application } from "../../../registry/define-application";
import { pluginDefinitionSchema } from "../../../registry/metadata";
import { pluginSelector } from "../../../registry/plugin-integrations";
import { installedApp } from "#cli/utils/installed-app";
import { readItem } from "./shadcn";

const installedApplication = async (cwd: string): Promise<Application> => {
  const { kind } = await installedApp(cwd);
  return applications[kind];
};

const siblingAddress = (source: string, name: string) => {
  if (/^@[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/u.test(source)) {
    return `${source.split("/")[0]}/${name}`;
  }
  if (/^https?:\/\//u.test(source)) {
    return new URL(`${name}.json`, source).href;
  }
  throw new Error(
    `Use a namespaced address or item URL for plugin selector ${source}.`
  );
};

// Keep the requested address as the recipe and dependency key. Only the
// verified concrete payload is pinned, installed and replayed.
export const readAppItem = async (
  source: string,
  cwd: string,
  app?: Application
) => {
  const item = await readItem(source, cwd);
  const selector = pluginSelector(item.meta?.chatjs);
  if (!selector) {
    return item;
  }
  if (
    item.type !== "registry:item" ||
    [
      item.files,
      item.registryDependencies,
      item.dependencies,
      item.devDependencies,
    ].some((list) => (list?.length ?? 0) > 0)
  ) {
    throw new Error(
      `Plugin selector ${source} must be a metadata-only registry:item. Move files and dependencies into its app implementations.`
    );
  }
  const target: Application = app ?? (await installedApplication(cwd));
  const appId = target.selection.shape.kind.value;
  if (!target.plugins || !Object.hasOwn(selector.apps, appId)) {
    throw new Error(
      `Plugin ${selector.id} has no integration for ${target.label}.`
    );
  }
  const address = siblingAddress(source, selector.apps[appId]);
  const concrete = await readItem(address, cwd);
  const definition = pluginDefinitionSchema.safeParse(concrete.meta?.chatjs);
  if (
    !definition.success ||
    definition.data.id !== selector.id ||
    definition.data.requiresApp !== appId
  ) {
    throw new Error(
      `${address} must provide plugin ${selector.id} with requiresApp "${appId}".`
    );
  }
  return concrete;
};

type AppItem = Awaited<ReturnType<typeof readAppItem>>;

// Validate fetched metadata before following any of its dependencies. A pinned
// upgrade prerequisite can stop expansion and use the installed graph instead.
export const readAppItems = async (
  sources: readonly string[],
  cwd: string,
  options: {
    app?: Application;
    items?: Map<string, AppItem>;
    inspect?: (source: string, item: AppItem) => boolean;
  } = {}
) => {
  const items = options.items ?? new Map<string, AppItem>();
  const dependencies = new Map<string, readonly string[]>();
  for (const batch of dependencyBatches(
    sources,
    (source) => dependencies.get(source) ?? []
  )) {
    // oxlint-disable-next-line no-await-in-loop -- The next level is declared in these payloads.
    const resolved = await Promise.all(
      batch.map(
        async (source) =>
          items.get(source) ?? (await readAppItem(source, cwd, options.app))
      )
    );
    for (const [index, item] of resolved.entries()) {
      const source = batch[index];
      if (items.has(source)) {
        continue;
      }
      items.set(source, item);
      if (options.inspect?.(source, item) !== false) {
        dependencies.set(source, item.registryDependencies ?? []);
      }
    }
  }
  return items;
};
