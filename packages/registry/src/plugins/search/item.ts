import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Search",
  registryDependencies: ["dialog", "@chatjs/search-core"],
  uiBase: "base",
  apps: {
    chat: {
      description: "Search chat titles and conversation text",
      dependencies: ["@trpc/server", "drizzle-orm", "lucide-react"],
      registryDependencies: [
        "sidebar",
        "@chatjs/search-ui",
        "@chatjs/conversation-maintenance",
      ],
    },
    board: {
      description: "Find messages and open threads in Board channels.",
      registryDependencies: ["avatar", "button", "command"],
    },
  },
});
