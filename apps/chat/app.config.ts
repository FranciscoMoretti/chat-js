import type { AppConfig } from "./lib/web-config";

export const application = {
  dependencies: ["database"] as const,
};

const MAX_ATTACHMENT_BYTES = 1_048_576;

export default {
  appDescription: "Chat with AI, explore ideas, and work with files and tools.",
  appName: "Chat",
  appPrefix: "chatjs",
  appUrl: "https://chat.chatjs.dev",
  attachments: {
    allowWorkspaceFiles: true,
    acceptedTypes: {
      "application/pdf": [".pdf"],
      "image/jpeg": [".jpg", ".jpeg"],
      "image/png": [".png"],
    },
    // 1MB
    maxBytes: MAX_ATTACHMENT_BYTES,
    maxDimension: 2048,
  },
  authentication: {
    // Requires AUTH_GITHUB_ID + AUTH_GITHUB_SECRET
    github: true,
    // Requires AUTH_GOOGLE_ID + AUTH_GOOGLE_SECRET
    google: true,
    // Requires VERCEL_APP_CLIENT_ID + VERCEL_APP_CLIENT_SECRET
    vercel: true,
  },
} satisfies AppConfig;
