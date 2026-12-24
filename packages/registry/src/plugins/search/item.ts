import { definePluginItem } from "../../../authoring";

export default [
  definePluginItem({
    id: "search",
    title: "Search",
    description: "Search chat titles and conversation text",
    dependencies: ["@trpc/server", "drizzle-orm", "lucide-react"],
    registryDependencies: [
      "dialog",
      "sidebar",
      "@chatjs/search-core",
      "@chatjs/search-ui",
      "@chatjs/conversation-maintenance",
    ],
    uiBase: "base",
    requiresApp: "chat",
    databaseSchemas: ["chatjs/plugins/search/search-schema.ts"],
  }),
  definePluginItem({
    id: "search",
    title: "Search",
    description: "Find messages and open threads in Board channels.",
    registryDependencies: [
      "avatar",
      "button",
      "command",
      "dialog",
      "@chatjs/search-core",
    ],
    uiBase: "base",
    requiresApp: "board",
  }),
];
