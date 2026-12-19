import type { InstallationCatalogItem } from "./installation-catalog";
import type { CreateIcon } from "./create-icons";
import type { RegistryItem } from "shadcn/schema";
import { pluginDefinitionSchema } from "./metadata";
import type { PluginDefinition } from "./metadata";

type PluginItem = Omit<RegistryItem, "type" | "meta" | "files" | "name"> & {
  icon?: CreateIcon;
  preview?: InstallationCatalogItem["preview"];
  boardPreview?: InstallationCatalogItem["boardPreview"];
  integration?: string;
  name: string;
};

export const pluginItem = (
  paths: readonly string[],
  { icon, integration, preview, boardPreview, ...item }: PluginItem,
  options: Omit<
    PluginDefinition,
    "id" | "kind" | "contractVersion" | "files"
  > = {}
) => {
  const prefix =
    integration === undefined ? undefined : `integrations/${integration}/`;
  const files = paths.flatMap((file) => {
    if (
      file.startsWith("integrations/") &&
      (prefix === undefined || !file.startsWith(prefix))
    ) {
      return [];
    }
    const relative = (
      prefix !== undefined && file.startsWith(prefix)
        ? file.slice(prefix.length)
        : file
    ).replace(/^src\//u, "");
    if (
      relative.startsWith("adapters/") &&
      !/^adapters\/(?:agent|app)\//u.test(relative)
    ) {
      throw new Error(
        `Invalid plugin adapter: ${file}. Use adapters/app/ or adapters/agent/.`
      );
    }
    const target = relative.startsWith("adapters/")
      ? `~/${relative.slice("adapters/".length)}`
      : `~/chatjs/plugins/${item.name}/${relative}`;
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
