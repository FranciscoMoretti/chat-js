import type { InstallationCatalogItem } from "../../installation-catalog";
import type { CreateIcon } from "../../create-icons";
import type { RegistryItem } from "shadcn/schema";
import { pluginDefinitionSchema } from "../../metadata";
import type { PluginDefinition } from "../../metadata";
import sources from "../source-files.generated.json" with { type: "json" };

type PluginItem = Omit<RegistryItem, "type" | "meta" | "files" | "name"> & {
  icon?: CreateIcon;
  preview?: InstallationCatalogItem["preview"];
  boardPreview?: InstallationCatalogItem["boardPreview"];
  integration?: string;
  name: keyof typeof sources.plugins;
};

export const definePluginItem = (
  { icon, integration, preview, boardPreview, ...item }: PluginItem,
  options: Omit<
    PluginDefinition,
    "id" | "kind" | "contractVersion" | "files"
  > = {}
) => {
  const prefix =
    integration === undefined ? undefined : `integrations/${integration}/`;
  const files = sources.plugins[item.name].flatMap((file) => {
    if (
      file.startsWith("integrations/") &&
      (prefix === undefined || !file.startsWith(prefix))
    ) {
      return [];
    }
    const relative =
      prefix !== undefined && file.startsWith(prefix)
        ? file.slice(prefix.length)
        : file;
    const target = relative.startsWith("adapters/")
      ? `~/${relative.slice("adapters/".length)}`
      : `~/chatjs/plugins/${item.name}/${relative.replace(/^src\//u, "")}`;
    return [
      {
        path: `src/plugins/${item.name}/${file}`,
        target,
        type: "registry:file" as const,
      },
    ];
  });
  if (
    integration !== undefined &&
    !files.some((file) =>
      file.path.startsWith(`src/plugins/${item.name}/${prefix}`)
    )
  ) {
    throw new Error(`Missing ${item.name} integration: ${integration}`);
  }
  const targets = new Set(files.map(({ target }) => target));
  if (targets.size !== files.length) {
    throw new Error(
      `Duplicate installation target in ${item.name} (${integration ?? "default"})`
    );
  }
  return {
    ...item,
    name: integration === undefined ? item.name : `${item.name}-${integration}`,
    files,
    type: "registry:item" as const,
    meta: {
      ...(icon && { icon }),
      ...(preview && { preview }),
      ...(boardPreview && { boardPreview }),
      chatjs: pluginDefinitionSchema.parse({
        ...options,
        ...(integration !== undefined && { requiresHost: integration }),
        contractVersion: 3,
        kind: "plugin",
        id: item.name,
        files: files.map(({ target }) => target.slice("~/".length)),
      }),
    },
  };
};
