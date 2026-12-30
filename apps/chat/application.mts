import {
  defineApplication,
  defineWebApplication,
} from "../../packages/registry/define-application";

const web = defineWebApplication("chat", {
  label: "Chat",
  plugins: {
    capabilities: ["file-viewer-actions", "markdown", "desktop"],
    defaults: ["model-picker"],
  },
  registryTools: true,
  modelPicker: true,
});

export const application = defineApplication((z) => ({
  ...web,
  selection: web.selection.extend({
    connectAgent: z.literal(true).optional(),
  }),
}));
