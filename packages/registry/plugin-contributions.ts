import type { InstallationSelection } from "./installation";
import type { PluginDefinition } from "./metadata";
import type { PluginEntry } from "./plugin-entry";
import { pluginRoutes } from "./plugin-entry";

// The discovery path doubles as the stable slot ID. The exclusive group
// can span slots, for example the sign-out and sign-in UI.
export const pluginSlots = (plugin: PluginDefinition) =>
  pluginRoutes(plugin).map(({ file, composition, exclusive }) => ({
    slot: file,
    composition,
    exclusive,
    owner: plugin.id,
  }));

type Project = Pick<InstallationSelection, "app" | "hosting">;

const validateWorker = (
  plugin: PluginDefinition,
  routes: ReturnType<typeof pluginRoutes>,
  { app, hosting }: Project
) => {
  if (app?.kind !== "board") {
    return;
  }
  if (
    app.connectAgent &&
    plugin.files.some((file) => file.startsWith("agent/"))
  ) {
    throw new Error(
      `${plugin.id} installs agent files. Use Board’s own worker or remove this plugin.`
    );
  }
  if (routes.some(({ file }) => file === "board/agent-runtime.ts")) {
    if (app.connectAgent) {
      throw new Error(
        `${plugin.id} needs Board’s own worker for named agents. Create an agent in Board or remove this plugin.`
      );
    }
    if (app.backend === "postgres" && hosting?.target !== "self-hosted") {
      throw new Error(
        `${plugin.id} needs managed Board on Vercel or a self-hosted Board with PostgreSQL for named agents.`
      );
    }
  }
};

// Create, planning and sync must reject the same target set, before any source is installed.
export const validatePluginContributions = (
  plugins: readonly PluginDefinition[],
  project: Project = {}
) => {
  const byFile = new Map<string, PluginDefinition[]>();
  const owners = new Map<string, string>();
  const claim = (exclusive: string, id: string) => {
    const owner = owners.get(exclusive);
    if (owner !== undefined && owner !== id) {
      throw new Error(
        `Only one plugin may supply ${exclusive}. Both ${owner} and ${id} provide it. Keep one provider and remove the other.`
      );
    }
    owners.set(exclusive, id);
  };
  const authenticators = new Set(["chatjs-gateway"]);
  const ids = new Set(plugins.map(({ id }) => id));
  for (const plugin of plugins) {
    const routes = pluginRoutes(plugin);
    validateWorker(plugin, routes, project);
    if (plugin.files.includes(`chatjs/plugins/${plugin.id}/tool-ui.ts`)) {
      if (!plugin.nativeTool) {
        throw new Error(
          `${plugin.id}: tool-ui.ts requires a nativeTool name and source.`
        );
      }
      const key = `tool-ui:${plugin.nativeTool.name}`;
      if (owners.has(key)) {
        throw new Error(
          `Duplicate native tool UI: ${plugin.nativeTool.name}. Select one renderer.`
        );
      }
      owners.set(key, plugin.id);
    }
    const missing = plugin.requiresPlugins?.filter((id) => !ids.has(id)) ?? [];
    if (missing.length > 0) {
      throw new Error(
        `${plugin.id} requires installed plugin${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Select an explicit source for each missing plugin.`
      );
    }
    for (const { file, exclusive } of routes) {
      const contributors = byFile.get(file) ?? [];
      contributors.push(plugin);
      byFile.set(file, contributors);
      if (exclusive === undefined) {
        continue;
      }
      // A single provider may own both the auth form and sign-out.
      claim(exclusive, plugin.id);
    }
    for (const kind of plugin.streamdown ?? []) {
      claim(`Streamdown ${kind}`, plugin.id);
    }
    const identity = plugin.sessionAuthenticator;
    if (identity !== undefined) {
      if (authenticators.has(identity)) {
        throw new Error(`Duplicate or reserved plugin identity: ${identity}`);
      }
      authenticators.add(identity);
    }
  }
  return (file: PluginEntry): readonly PluginDefinition[] =>
    byFile.get(file) ?? [];
};
