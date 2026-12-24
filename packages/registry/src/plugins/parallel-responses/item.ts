import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "parallel-responses",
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
  preview: "sample",
  uiBase: "base",
  requiresApp: "chat",
  databaseSchemas: [
    "chatjs/plugins/parallel-responses/response-group-schema.ts",
  ],
});
