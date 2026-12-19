import type { PluginDefinition } from "../../../registry/metadata";
import type { PluginEntry } from "../../../registry/plugin-entry";
import { pluginRoutes } from "../../../registry/plugin-entry";

// Planning and sync must reject the same target set, before any source is installed.
export const validatePluginContributions = (
  plugins: readonly PluginDefinition[]
) => {
  const byFile = new Map<PluginEntry, PluginDefinition[]>();
  const owners = new Map<string, string>();
  const authenticators = new Set(["chatjs-gateway"]);
  const ids = new Set(plugins.map(({ id }) => id));
  for (const plugin of plugins) {
    const missing = plugin.requiresPlugins?.filter((id) => !ids.has(id)) ?? [];
    if (missing.length > 0) {
      throw new Error(
        `${plugin.id} requires installed plugin${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}`
      );
    }
    for (const { file, composition, exclusive } of pluginRoutes(plugin)) {
      const contributors = byFile.get(file) ?? [];
      contributors.push(plugin);
      byFile.set(file, contributors);
      if (composition === "contribute") {
        continue;
      }
      // A single provider may own both the auth form and sign-out.
      const owner = owners.get(exclusive);
      if (owner !== undefined && owner !== plugin.id) {
        throw new Error(
          `Only one plugin may supply ${exclusive}. Both ${owner} and ${plugin.id} provide it.`
        );
      }
      owners.set(exclusive, plugin.id);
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
