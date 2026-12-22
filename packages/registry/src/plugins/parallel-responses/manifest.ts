import { definePluginItem } from "../define-item";

export const parallelResponsesItem = definePluginItem(
  {
    name: "parallel-responses",
    preview: "sample",
    title: "Parallel Responses",
    description:
      "Compare independent replies from one or more models and continue from any response.",
    dependencies: [
      "@tanstack/react-query",
      "@trpc/client",
      "@trpc/server",
      "superjson",
      "drizzle-orm",
      "lucide-react",
      "uuid",
    ],
    registryDependencies: [
      "dropdown-menu",
      "label",
      "switch",
      "button",
      "@chatjs/chat-model-selector",
      "@chatjs/model-selector-ui",
    ],
  },
  {
    requiresApp: "chat",
    uiBase: "base",
    databaseSchemas: [
      "chatjs/plugins/parallel-responses/response-group-schema.ts",
    ],
  }
);
