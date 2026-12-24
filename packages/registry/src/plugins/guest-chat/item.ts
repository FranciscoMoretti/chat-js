import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "guest-chat",
  title: "Guest chat",
  description:
    "Disposable text chat for visitors with isolated sessions and bounded cleanup",
  dependencies: ["ai", "drizzle-orm", "zod"],
  registryDependencies: ["@chatjs/chat-transcript", "@chatjs/scoped-sessions"],
  preview: "guest",
  uiBase: "base",
  requiresApp: "chat",
  databaseSchemas: ["chatjs/plugins/guest-chat/guest-schema.ts"],
  sessionAuthenticator: "chatjs-disposable-guest",
});
