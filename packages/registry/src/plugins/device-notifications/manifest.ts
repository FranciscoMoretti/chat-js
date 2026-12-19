import { definePluginItem } from "../define-item";

export const boardDeviceNotificationsItem = definePluginItem(
  {
    name: "device-notifications",
    preview: "installed",
    integration: "board",
    boardPreview: "notification",
    title: "Device notifications",
    description:
      "Get alerts for mentions, replies and task assignments while Board is open.",
    dependencies: ["@vercel/board", "zod"],
    registryDependencies: ["button"],
  },
  { uiBase: "base" }
);
