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
      `Plugin selector ${source} must be a metadata-only registry:item. Move files and dependencies into its integrations.`
    );
  }
  const target: Application = app ?? (await installedApplication(cwd));
  const host = target.plugins?.host;
  if (host === undefined || !Object.hasOwn(selector.integrations, host)) {
    throw new Error(
      `Plugin ${selector.id} has no integration for ${target.label}.`
    );
  }
  const address = siblingAddress(source, selector.integrations[host]);
  const concrete = await readItem(address, cwd);
  const definition = pluginDefinitionSchema.safeParse(concrete.meta?.chatjs);
  if (
    !definition.success ||
    definition.data.id !== selector.id ||
    definition.data.requiresHost !== host
  ) {
    throw new Error(
      `${address} must provide plugin ${selector.id} with requiresHost "${host}".`
    );
  }
  return concrete;
};
