import { defineApplication } from "../registry/define-application";

export const noneApplication = defineApplication((z) => ({
  selection: z.strictObject({ kind: z.literal("none") }),
  label: "Agent only",
  infrastructure: {
    database: false,
    files: false,
    sandbox: false,
    selectableWorkflows: true,
  },
  modelPicker: false,
  desktop: false,
  setup: [],
  web: false,
  template: "agent",
  workerRoot: ".",
  chatSdk: "4.44.0",
  interactiveApproval: true,
  requiresBun: false,
  optional: [],
  required: [],
  unavailable: {},
}));
