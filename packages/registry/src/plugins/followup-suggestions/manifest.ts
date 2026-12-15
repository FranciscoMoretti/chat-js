import { definePluginItem } from "../define-item";

export const followupSuggestionsItem = definePluginItem(
  {
    dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
    name: "followup-suggestions",
    description: "Durable follow-up suggestions for completed answers",
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/followup-suggestions/followup-schema.ts"],
  }
);
