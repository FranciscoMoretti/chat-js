import { pluginItem } from "../../plugin-item";
import sources from "../source-files.generated.json" with { type: "json" };

export const definePluginItem = (
  item: Parameters<typeof pluginItem>[1] & {
    name: keyof typeof sources.plugins;
  },
  options?: Parameters<typeof pluginItem>[2]
) => pluginItem(sources.plugins[item.name], item, options);
