import { definePluginItem } from "../define-item";

export const searchItem = definePluginItem(
  {
    dependencies: [
      "@tanstack/react-query",
      "@trpc/server",
      "drizzle-orm",
      "lucide-react",
    ],
    name: "search",
    registryDependencies: ["dialog", "sidebar", "@chatjs/search-ui"],
    description: "Search chat titles and conversation text",
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/search/search-schema.ts"],
  }
);
