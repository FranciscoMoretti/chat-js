import { definePluginItem } from "../../../authoring";

export default [
  definePluginItem({
    id: "ai-titles",
    title: "AI titles",
    description: "Automatically name new chats with AI",
    preview: "sample",
    requiresApp: "chat",
  }),
  definePluginItem({
    id: "ai-titles",
    title: "AI titles",
    description: "Show short AI-generated titles when you open a Board thread.",
    dependencies: ["@tanstack/react-query", "drizzle-orm"],
    registryDependencies: ["@chatjs/board-generation"],
    preview: "sample",
    boardPreview: "title",
    requiresApp: "board",
    databaseSchemas: ["chatjs/plugins/ai-titles/board-schema.ts"],
  }),
];
