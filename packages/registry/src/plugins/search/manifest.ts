import { definePluginItem } from "../define-item";

export const searchItem = definePluginItem(
  {
    dependencies: ["@trpc/server", "drizzle-orm", "lucide-react"],
    name: "search",
    integration: "conversation",
    title: "Search",
    registryDependencies: [
      "dialog",
      "sidebar",
      "@chatjs/search-core",
      "@chatjs/search-ui",
      "@chatjs/conversation-maintenance",
    ],
    description: "Search chat titles and conversation text",
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/search/search-schema.ts"],
  }
);

export const boardSearchItem = definePluginItem(
  {
    name: "search",
    integration: "board",
    title: "Search",
    description: "Find messages and open threads in Board channels.",
    registryDependencies: [
      "avatar",
      "button",
      "command",
      "dialog",
      "@chatjs/search-core",
    ],
  },
  { uiBase: "base" }
);
