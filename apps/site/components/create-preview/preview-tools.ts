import { pluginSlots } from "../../../../packages/registry/plugin-contributions";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import { pluginItems } from "../../../../packages/registry/src/plugins/catalog";
import { toolItems } from "../../../../packages/registry/src/tools/catalog";

// Only compiled local components may run in the preview. Native workflows
// have no composer action unless an installed plugin supplies their UI.
export const previewTools = ({
  tools,
  plugins,
  eve,
}: Pick<
  InstallationSelection,
  "tools" | "plugins" | "eve"
>): ReadonlySet<string> => {
  const selected = new Set(eve);
  const available = new Set<string>();
  for (const item of toolItems) {
    const definition = item.meta.chatjs;
    if (!tools.includes(definition.id)) {
      continue;
    }
    selected.add(`@chatjs/${item.name}`);
    for (const tool of definition.tools) {
      if (
        tool.workflow !== true ||
        tool.rendererExport !== undefined ||
        tool.composer !== undefined
      ) {
        available.add(definition.slot ?? tool.toolExport);
      }
    }
  }
  for (const item of pluginItems) {
    const plugin = item.meta.chatjs;
    const binding = plugin.nativeTool;
    if (
      binding &&
      plugins.includes(plugin.id) &&
      selected.has(binding.source) &&
      pluginSlots(plugin).some(({ slot }) => slot === "tool-ui.ts")
    ) {
      available.add(binding.name);
    }
  }
  return available;
};
