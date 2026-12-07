import { definePluginItem } from "../define-item";

export const boardSearchItem = definePluginItem(
  {
    name: "board-search",
    title: "Search",
    description: "Find messages and open threads across Board channels.",
    board: {
      description: "Find messages and open threads across Board channels.",
      slot: "thread-search",
    },
    registryDependencies: ["dialog", "@chatjs/search-ui"],
    files: [
      {
        path: "src/plugins/board-search/src/board-search.tsx",
        target: "~/chatjs/plugins/board-search/board-search.tsx",
        type: "registry:file",
      },
    ],
  },
  { uiBase: "base" }
);
