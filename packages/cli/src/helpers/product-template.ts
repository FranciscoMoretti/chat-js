// These paths belong to the Chat application. The Next host supplies the account,
// shared UI, database and build files that both products consume.
export const chatProductPaths = [
  "agent",
  "app/(chat)/page.tsx",
  "app/(chat)/chat",
  "app/(chat)/project",
  "app/(chat)/share",
  "app/(chat)/gallery",
  "app/api/agent-conversations",
  "app/api/agent-workspaces",
  "app/api/chat-model",
  "app/api/eve",
  "app/api/eve-guest",
  "application.config.ts",
  "integrations/database.ts",
  "lib/eve/installed-tools.test.ts",
  "lib/eve/worker-dependencies.ts",
  "lib/eve/worker-root.ts",
  "next.config.ts",
  "proxy.ts",
  "vercel.json",
] as const;

export const isChatProductPath = (relative: string): boolean => {
  const normalized = relative.replaceAll("\\", "/");
  return chatProductPaths.some(
    (entry) => normalized === entry || normalized.startsWith(`${entry}/`)
  );
};
