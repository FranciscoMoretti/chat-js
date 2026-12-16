import type { RegistryItem } from "shadcn/schema";

export const searchUiItem: RegistryItem = {
  name: "search-ui",
  type: "registry:item",
  description: "Search results, keyboard navigation, and query debouncing.",
  dependencies: ["lucide-react", "@tanstack/react-query"],
  registryDependencies: [
    "dialog",
    "alert",
    "button",
    "command",
    "empty",
    "skeleton",
  ],
  files: [
    "search.tsx",
    "use-search.ts",
    "search-command.tsx",
    "search-results-view.tsx",
    "use-debounced-search.ts",
  ].map((file) => ({
    path: `src/ui/search/${file}`,
    target: `~/chatjs/ui/search/${file}`,
    type: "registry:file",
  })),
};
