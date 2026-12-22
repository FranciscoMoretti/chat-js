import { defineWebApplication } from "../../packages/registry/define-application";

export const application = defineWebApplication("chat", {
  label: "Chat",
  plugins: {
    capabilities: ["file-viewer-actions", "markdown", "desktop"],
    defaults: ["model-picker"],
  },
  reports: "account",
  registryTools: true,
  modelPicker: true,
});
