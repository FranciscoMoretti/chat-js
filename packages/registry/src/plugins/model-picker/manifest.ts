import { definePluginItem } from "../define-item";

export const modelPickerItem = definePluginItem(
  {
    name: "model-picker",
    preview: "sample",
    title: "Model picker",
    description: "Choose one model for each turn in the composer.",
    registryDependencies: [
      "@chatjs/chat-model-selector",
      "@chatjs/model-selector-ui",
    ],
  },
  { requiresApp: "chat", uiBase: "base" }
);
