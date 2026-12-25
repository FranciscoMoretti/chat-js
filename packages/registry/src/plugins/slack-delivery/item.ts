import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Slack delivery",
  description: "Choose whether a Board message syncs to Slack.",
  dependencies: ["@tanstack/react-query", "zod"],
  registryDependencies: ["button"],
  uiBase: "base",
});
