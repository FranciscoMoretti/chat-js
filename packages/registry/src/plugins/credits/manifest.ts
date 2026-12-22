import { definePluginItem } from "../define-item";

export const creditsItem = definePluginItem(
  {
    name: "credits",
    dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
    description: "Credit balances, spending admission, and atomic usage debits",
  },
  {
    requiresApp: "chat",
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/credits/credits-schema.ts"],
  }
);
