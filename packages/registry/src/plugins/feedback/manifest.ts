import { definePluginItem } from "../define-item";

export const feedbackItem = definePluginItem(
  {
    dependencies: [
      "@tanstack/react-query",
      "@trpc/server",
      "drizzle-orm",
      "lucide-react",
      "sonner",
    ],
    name: "feedback",
    integration: "conversation",
    title: "Feedback",
    description: "Private feedback on assistant messages",
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/feedback/feedback-schema.ts"],
  }
);

export const boardFeedbackItem = definePluginItem(
  {
    dependencies: [
      "@tanstack/react-query",
      "drizzle-orm",
      "lucide-react",
      "sonner",
      "zod",
    ],
    name: "feedback",
    integration: "board",
    boardPreview: "agent-reply",
    title: "Feedback",
    description: "Privately rate agent replies in Board threads.",
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/feedback/board-schema.ts"],
  }
);
