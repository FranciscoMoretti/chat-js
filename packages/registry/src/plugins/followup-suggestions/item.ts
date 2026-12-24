import { definePluginItem } from "../../../authoring";

export default [
  definePluginItem({
    id: "followup-suggestions",
    title: "Follow-up suggestions",
    description: "Durable follow-up suggestions for completed answers",
    dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
    registryDependencies: ["button"],
    uiBase: "base",
    requiresApp: "chat",
    databaseSchemas: ["chatjs/plugins/followup-suggestions/followup-schema.ts"],
  }),
  definePluginItem({
    id: "followup-suggestions",
    title: "Follow-up suggestions",
    description:
      "Suggest related questions for an agent reply and add one to your draft.",
    dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
    registryDependencies: ["button", "popover", "@chatjs/board-generation"],
    preview: "sample",
    boardPreview: "agent-reply",
    uiBase: "base",
    requiresApp: "board",
    databaseSchemas: ["chatjs/plugins/followup-suggestions/board-schema.ts"],
  }),
];
