import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Guest chat",
  description:
    "Disposable text chat for visitors with isolated sessions and bounded cleanup",
  dependencies: ["ai", "drizzle-orm", "lucide-react", "zod"],
  registryDependencies: ["@chatjs/chat-transcript", "@chatjs/scoped-sessions"],
  preview: "guest",
  uiBase: "base",
  requiresApp: "chat",
  sessionAuthenticator: "chatjs-disposable-guest",
});
