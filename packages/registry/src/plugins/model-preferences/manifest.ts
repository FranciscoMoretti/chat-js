import { definePluginItem } from "../define-item";

export const modelPreferencesItem = definePluginItem(
  {
    name: "model-preferences",
    preview: "sample",
    registryDependencies: [
      "button",
      "input",
      "sidebar",
      "skeleton",
      "switch",
      "table",
      "@chatjs/settings-page",
      "@chatjs/model-features",
      "@chatjs/model-logo",
    ],
    dependencies: [
      "@tanstack/react-query",
      "drizzle-orm",
      "lucide-react",
      "sonner",
    ],
    description: "Per-user model visibility and model settings",
  },
  {
    requiresApp: "chat",
    uiBase: "base",
    databaseSchemas: [
      "chatjs/plugins/model-preferences/model-preferences-schema.ts",
    ],
  }
);
