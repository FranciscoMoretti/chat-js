import type { CreateIcon } from "./create-icons";
import type { RegistryItem } from "shadcn/schema";
import { pluginDefinitionSchema } from "./metadata";
import type { PluginDefinition } from "./metadata";

type PluginItem = Omit<RegistryItem, "type" | "meta" | "files" | "name"> & {
  icon?: CreateIcon;
  preview?: "sample" | "installed" | "guest";
  boardPreview?: string;
  app?: string;
  name: string;
};

export const pluginItem = (
  paths: readonly string[],
  { icon, app, preview, boardPreview, ...item }: PluginItem,
  options: Omit<
    PluginDefinition,
    "id" | "kind" | "contractVersion" | "files"
  > = {}
) => {
  const prefix = app === undefined ? undefined : `apps/${app}/`;
  const files = paths.flatMap((file) => {
    if (
      file.startsWith("apps/") &&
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
    app !== undefined &&
    !files.some((file) =>
      file.path.startsWith(`src/plugins/${item.name}/${prefix}`)
    )
  ) {
    throw new Error(`Missing ${item.name} app: ${app}`);
  }
  const targets = new Set(files.map(({ target }) => target));
  if (targets.size !== files.length) {
    throw new Error(
      `Duplicate installation target in ${item.name} (${app ?? "default"})`
    );
  }
  const schema = `chatjs/plugins/${item.name}/database/tables.ts`;
  const databaseSchemas = new Set(targets.has(`~/${schema}`) ? [schema] : []);
  for (const path of options.databaseSchemas ?? []) {
    if (
      !path.startsWith(`chatjs/plugins/${item.name}/`) ||
      !targets.has(`~/${path}`)
    ) {
      throw new Error(
        `${item.name}: schema ${path} must be a file in the selected plugin.`
      );
    }
    databaseSchemas.add(path);
  }
  return {
    ...item,
    name: app === undefined ? item.name : `${item.name}-${app}`,
    files,
    type: "registry:item" as const,
    meta: {
      ...(icon && { icon }),
      ...(preview && { preview }),
      ...(boardPreview !== undefined && { boardPreview }),
      chatjs: pluginDefinitionSchema.parse({
        ...options,
        ...(databaseSchemas.size > 0 && {
          databaseSchemas: [...databaseSchemas],
        }),
        ...(app !== undefined && { requiresApp: app }),
        contractVersion: 4,
        kind: "plugin",
        id: item.name,
        files: files.map(({ target }) => target.slice("~/".length)),
      }),
    },
  };
};
