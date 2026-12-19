import type { RegistryItem } from "shadcn/schema";

const searchFiles = (...files: string[]) =>
  files.map((file) => ({
    path: `src/ui/search/${file}`,
    target: `~/chatjs/ui/search/${file}`,
    type: "registry:file" as const,
  }));

export const searchCoreItem: RegistryItem = {
  name: "search-core",
  type: "registry:item",
  description: "Search queries, debouncing and keyboard navigation.",
  dependencies: ["@tanstack/react-query"],
  registryDependencies: ["command"],
  files: searchFiles(
    "use-search.ts",
    "search-command.tsx",
    "use-debounced-search.ts"
  ),
};

export const searchUiItem: RegistryItem = {
  name: "search-ui",
  type: "registry:item",
  description: "Search dialog and results panel.",
  dependencies: ["lucide-react"],
  registryDependencies: [
    "@chatjs/search-core",
    "dialog",
    "alert",
    "button",
    "empty",
    "skeleton",
  ],
  files: searchFiles("search.tsx", "search-results-view.tsx"),
};
