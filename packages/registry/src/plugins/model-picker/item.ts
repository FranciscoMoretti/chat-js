import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "model-picker",
  title: "Model picker",
  description: "Choose one model for each turn in the composer.",
  registryDependencies: [
    "@chatjs/chat-model-selector",
    "@chatjs/model-selector-ui",
  ],
  preview: "sample",
  uiBase: "base",
  requiresApp: "chat",
});
