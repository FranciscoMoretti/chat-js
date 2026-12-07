import type { PluginDefinition } from "./metadata";
import type { AppKind } from "./app-kind";

export const hasPluginEntry = (
  plugin: Pick<PluginDefinition, "id" | "files">,
  file: string
): boolean => plugin.files.includes(`chatjs/plugins/${plugin.id}/${file}`);

/** Previously installed Board Search descriptors already declare the slot file. */
export const pluginSupportsApp = (
  plugin: Readonly<{
    id: string;
    files: readonly string[];
    apps?: readonly AppKind[];
  }>,
  app: AppKind
): boolean =>
  plugin.apps?.includes(app) ??
  (plugin.files.includes(`chatjs/plugins/${plugin.id}/board-search.tsx`)
    ? app === "board"
    : app === "chat");
