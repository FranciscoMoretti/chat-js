import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Model preferences",
  description: "Per-user model visibility and model settings",
  dependencies: [
    "@tanstack/react-query",
    "drizzle-orm",
    "lucide-react",
    "sonner",
  ],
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
  preview: "sample",
  uiBase: "base",
  requiresApp: "chat",
});
