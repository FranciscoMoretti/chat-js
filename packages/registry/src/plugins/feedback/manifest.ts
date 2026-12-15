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
    description: "Private feedback on assistant messages",
  },
  {
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/feedback/feedback-schema.ts"],
  }
);
