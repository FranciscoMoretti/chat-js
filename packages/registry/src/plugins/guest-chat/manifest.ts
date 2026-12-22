import { definePluginItem } from "../define-item";

export const guestChatItem = definePluginItem(
  {
    registryDependencies: [
      "@chatjs/chat-transcript",
      "@chatjs/scoped-sessions",
    ],
    name: "guest-chat",
    preview: "guest",
    description:
      "Disposable text chat for visitors with isolated sessions and bounded cleanup",
    dependencies: ["ai", "drizzle-orm", "zod"],
  },
  {
    requiresApp: "chat",
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/guest-chat/guest-schema.ts"],
    sessionAuthenticator: "chatjs-disposable-guest",
  }
);
