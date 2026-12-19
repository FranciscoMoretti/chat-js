import { definePluginItem } from "../define-item";

export const followupSuggestionsItem = definePluginItem(
  {
    integration: "conversation",
    registryDependencies: ["button"],
    dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
    name: "followup-suggestions",
    title: "Follow-up suggestions",
    description: "Durable follow-up suggestions for completed answers",
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/followup-suggestions/followup-schema.ts"],
  }
);

export const boardSuggestionsItem = definePluginItem(
  {
    name: "followup-suggestions",
    integration: "board",
    boardPreview: "agent-reply",
    preview: "sample",
    title: "Follow-up suggestions",
    description:
      "Suggest related questions for an agent reply and add one to your draft.",
    registryDependencies: ["button", "popover", "@chatjs/board-generation"],
    dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/followup-suggestions/board-schema.ts"],
  }
);
