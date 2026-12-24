import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "device-notifications",
  title: "Device notifications",
  description:
    "Get alerts for mentions, replies and task assignments while Board is open.",
  dependencies: ["@vercel/board", "zod"],
  registryDependencies: ["button"],
  preview: "installed",
  boardPreview: "notification",
  uiBase: "base",
  requiresApp: "board",
});
