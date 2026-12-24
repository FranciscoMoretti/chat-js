import { definePluginItem } from "../../../authoring";

export default [
  definePluginItem({
    id: "feedback",
    title: "Feedback",
    description: "Private feedback on assistant messages",
    dependencies: [
      "@tanstack/react-query",
      "@trpc/server",
      "drizzle-orm",
      "lucide-react",
      "sonner",
    ],
    uiBase: "base",
    requiresApp: "chat",
    databaseSchemas: ["chatjs/plugins/feedback/feedback-schema.ts"],
  }),
  definePluginItem({
    id: "feedback",
    title: "Feedback",
    description: "Privately rate agent replies in Board threads.",
    dependencies: [
      "@tanstack/react-query",
      "drizzle-orm",
      "lucide-react",
      "sonner",
      "zod",
    ],
    boardPreview: "agent-reply",
    uiBase: "base",
    requiresApp: "board",
    databaseSchemas: ["chatjs/plugins/feedback/board-schema.ts"],
  }),
];
