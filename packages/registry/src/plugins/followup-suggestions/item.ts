import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Follow-up suggestions",
  dependencies: ["@tanstack/react-query", "drizzle-orm", "lucide-react"],
  registryDependencies: ["button"],
  uiBase: "base",
  requiresGateway: true,
  apps: {
    chat: {
      description: "Durable follow-up suggestions for completed answers",
    },
    board: {
      description:
        "Suggest related questions for an agent reply and add one to your draft.",
      registryDependencies: ["popover", "@chatjs/board-generation"],
      preview: "sample",
      boardPreview: "agent-reply",
    },
  },
});
