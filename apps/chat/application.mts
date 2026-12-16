import { defineWebApplication } from "../../packages/registry/define-application";

export const application = defineWebApplication("chat", {
  label: "Chat",
  plugins: {
    capabilities: ["file-viewer-actions"],
    host: "conversation",
    defaults: ["model-picker"],
  },
  reports: "account",
  modelPicker: true,
  desktop: true,
});
