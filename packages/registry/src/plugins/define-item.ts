import type { CreateIcon } from "../../create-icons";
import type { RegistryItem } from "shadcn/schema";
import { pluginDefinitionSchema } from "../../metadata";
import type { PluginDefinition } from "../../metadata";
import sources from "../source-files.generated.json" with { type: "json" };

type PluginItem = Omit<RegistryItem, "type" | "meta" | "files" | "name"> & {
  icon?: CreateIcon;
  name: keyof typeof sources.plugins;
};

export const definePluginItem = (
  { icon, ...item }: PluginItem,
  options: Omit<
    PluginDefinition,
    "id" | "kind" | "contractVersion" | "files"
  > = {}
) => {
  const files = sources.plugins[item.name].map((file) => ({
    path: `src/plugins/${item.name}/${file}`,
    target: file.startsWith("src/")
      ? `~/chatjs/plugins/${item.name}/${file.slice("src/".length)}`
      : `~/${file.slice("adapters/".length)}`,
    type: "registry:file" as const,
  }));
  return {
    ...item,
    files,
    type: "registry:item" as const,
    meta: {
      ...(icon && { icon }),
      chatjs: pluginDefinitionSchema.parse({
        ...options,
        contractVersion: 3,
        kind: "plugin",
        id: item.name,
        files: files.map(({ target }) => target.slice("~/".length)),
      }),
    },
  };
};
