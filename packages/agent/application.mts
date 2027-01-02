import { defineApplication } from "../registry/define-application";

export const standaloneModel = "openai/gpt-5-mini";

export const noneApplication = defineApplication((z) => ({
  selection: z.strictObject({ kind: z.literal("none") }),
  label: "Agent only",
  infrastructure: {
    database: false,
    files: false,
    sandbox: false,
    selectableWorkflows: true,
  },
  registryTools: false,
  modelPicker: false,
  setup: [],
  web: false,
  template: "agent",
  interactiveApproval: true,
  optional: [],
  required: [],
  unavailable: {},
}));
