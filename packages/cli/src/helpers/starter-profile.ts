import type { AppKind } from "../../../registry/app-kind";

const hostAppPaths = [
  "app/(auth)/login",
  "app/(auth)/register",
  "app/api/auth",
  "app/api/dev-login",
  "app/api/health",
  "app/apple-icon.png",
  "app/chatjs.css",
  "app/editor.css",
  "app/favicon.ico",
  "app/globals.css",
  "app/icon.svg",
  "app/layout.tsx",
  "app/loading.tsx",
  "app/manifest.ts",
  "app/not-found.tsx",
  "app/opengraph-image.alt.txt",
  "app/opengraph-image.png",
  "app/sitemap.ts",
];

const chatAppPaths = [
  "app/(auth)/device-login",
  "app/(chat)",
  "app/actions",
  "app/api/agent-conversations",
  "app/api/agent-workspaces",
  "app/api/chat-model",
  "app/api/cron",
  "app/api/eve",
  "app/api/eve-guest",
  "app/api/mcp",
  "app/api/trpc",
];

const chatOnlyFiles = [
  "agent",
  "components/app-sidebar.tsx",
  "components/chat/chat-account.tsx",
  "components/chat/chat-sidebar.tsx",
  "components/chat/connected-chat-sidebar.tsx",
  "components/settings",
  "components/sidebar-user-nav.tsx",
  "lib/cleanup/route.test.ts",
  "lib/eve/installed-tools.test.ts",
];

const isAtPath = (file: string, entry: string) =>
  file === entry || file.startsWith(`${entry}/`);

const includesPath = (file: string, entries: readonly string[]) =>
  entries.some((entry) => isAtPath(file, entry) || isAtPath(entry, file));

/** The Next host gets the routes for its selected starter. Board adds its own
 * routes and named worker from the Board source manifest. */
export const includesStarterHostPath = (app: AppKind, file: string) => {
  if (isAtPath(file, "app")) {
    return (
      includesPath(file, hostAppPaths) ||
      (app === "chat" && includesPath(file, chatAppPaths))
    );
  }
  return (
    app === "chat" || !chatOnlyFiles.some((entry) => isAtPath(file, entry))
  );
};
