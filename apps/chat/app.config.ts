import type { AppConfig } from "./lib/config";

export default {
  appDescription: "Chat with AI, explore ideas, and work with files and tools.",
  appName: "Chat",
  appPrefix: "chatjs",
  appUrl: "https://chat.chatjs.dev",
  authentication: {
    // Requires AUTH_GITHUB_ID + AUTH_GITHUB_SECRET
    github: true,
    // Requires AUTH_GOOGLE_ID + AUTH_GOOGLE_SECRET
    google: true,
    // Requires VERCEL_APP_CLIENT_ID + VERCEL_APP_CLIENT_SECRET
    vercel: true,
  },
} satisfies AppConfig;
