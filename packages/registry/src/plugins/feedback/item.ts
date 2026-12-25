import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Feedback",
  dependencies: [
    "@tanstack/react-query",
    "drizzle-orm",
    "lucide-react",
    "sonner",
  ],
  uiBase: "base",
  apps: {
    chat: {
      description: "Private feedback on assistant messages",
      dependencies: ["@trpc/server"],
    },
    board: {
      description: "Privately rate agent replies in Board threads.",
      dependencies: ["zod"],
      boardPreview: "agent-reply",
    },
  },
});
