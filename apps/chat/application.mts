import { defineApplication } from "../../packages/registry/define-application";

export const chatApplication = defineApplication((z) => ({
  selection: z.strictObject({ kind: z.literal("chat") }),
  label: "Chat",
  dependencies: ["database"],
  modelPicker: true,
  desktop: true,
  setup: [],
  web: true,
  template: "chat-app",
  workerRoot: ".",
  chatSdk: "4.44.0",
  interactiveApproval: true,
  requiresBun: false,
  optional: [],
  required: [],
  unavailable: {},
}));
