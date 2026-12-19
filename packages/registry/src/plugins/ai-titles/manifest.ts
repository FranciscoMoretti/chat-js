import { definePluginItem } from "../define-item";

export const aiTitlesItem = definePluginItem({
  name: "ai-titles",
  preview: "sample",
  integration: "conversation",
  dependencies: ["drizzle-orm"],
  description: "Automatically name new chats with AI",
});

export const boardTitlesItem = definePluginItem(
  {
    name: "ai-titles",
    preview: "sample",
    integration: "board",
    boardPreview: "title",
    dependencies: ["@tanstack/react-query", "drizzle-orm"],
    title: "AI titles",
    description: "Show short AI-generated titles when you open a Board thread.",
    registryDependencies: ["@chatjs/board-generation"],
  },
  { databaseSchemas: ["chatjs/plugins/ai-titles/board-schema.ts"] }
);
