import { definePluginItem } from "../define-item";

export const boardSearchItem = definePluginItem(
  {
    name: "board-search",
    title: "Search",
    description: "Find messages and open threads in Board channels.",
    dependencies: ["@tanstack/react-query"],
    registryDependencies: ["dialog", "@chatjs/search-ui"],
  },
  { uiBase: "base", requiresHost: "board" }
);
