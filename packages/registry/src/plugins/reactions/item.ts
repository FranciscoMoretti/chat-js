import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Message reactions",
  description: "React to Board messages and replies with emoji.",
  registryDependencies: ["button", "dropdown-menu"],
  boardPreview: "thread",
  uiBase: "base",
});
