import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "credits",
  title: "Credits",
  description: "Credit balances, spending admission, and atomic usage debits",
  dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
  uiBase: "base",
  requiresApp: "chat",
  databaseSchemas: ["chatjs/plugins/credits/credits-schema.ts"],
});
