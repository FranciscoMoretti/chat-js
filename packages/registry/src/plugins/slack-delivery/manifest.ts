import { definePluginItem } from "../define-item";

export const slackDeliveryItem = definePluginItem(
  {
    name: "slack-delivery",
    app: "board",
    title: "Slack delivery",
    description: "Choose whether a Board message syncs to Slack.",
    dependencies: ["@tanstack/react-query", "zod"],
    registryDependencies: ["button"],
  },
  { uiBase: "base" }
);
