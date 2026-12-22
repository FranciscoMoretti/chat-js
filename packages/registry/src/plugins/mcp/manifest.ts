import { definePluginItem } from "../define-item";

export const mcpItem = definePluginItem(
  {
    dependencies: [
      "@ai-sdk/mcp",
      "@hookform/resolvers",
      "@modelcontextprotocol/sdk",
      "@tanstack/react-query",
      "@trpc/server",
      "ajv",
      "drizzle-orm",
      "guarded-fetch",
      "lucide-react",
      "nuqs",
      "react-hook-form",
      "sonner",
      "superjson",
      "zod",
    ],
    description: "MCP connectors, management pages, OAuth and composer control",
    name: "mcp",
    registryDependencies: [
      "@chatjs/postgres-lock",
      "@chatjs/settings-page",
      "@chatjs/required-credentials",
      "badge",
      "button",
      "collapsible",
      "dialog",
      "dropdown-menu",
      "field",
      "input",
      "label",
      "scroll-area",
      "select",
      "separator",
      "skeleton",
      "spinner",
      "switch",
    ],
  },
  {
    requiresApp: "chat",
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/mcp/db/mcp-schema.ts"],
    envRequirements: [{ options: [["MCP_ENCRYPTION_KEY"]] }],
  }
);
export const mcpDefinition = mcpItem.meta.chatjs;
