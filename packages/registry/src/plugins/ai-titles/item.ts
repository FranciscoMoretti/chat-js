import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "AI titles",
  preview: "sample",
  requiresGateway: true,
  apps: {
    chat: { description: "Automatically name new chats with AI" },
    board: {
      description:
        "Show short AI-generated titles when you open a Board thread.",
      dependencies: ["@tanstack/react-query", "drizzle-orm"],
      registryDependencies: ["@chatjs/board-generation"],
      boardPreview: "title",
    },
  },
});
