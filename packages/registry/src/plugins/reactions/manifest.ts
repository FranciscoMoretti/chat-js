import { definePluginItem } from "../define-item";

export const boardReactionsItem = definePluginItem(
  {
    name: "reactions",
    integration: "board",
    boardPreview: "thread",
    title: "Message reactions",
    description: "React to Board messages and replies with emoji.",
    registryDependencies: ["button", "dropdown-menu"],
  },
  { uiBase: "base" }
);
