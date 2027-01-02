import type { AppConfig } from "./lib/config";

export default {
  appName: "Board",
  appPrefix: "board",
  appDescription: "Channels, threads, and tasks for your team and agent.",
  authentication: { github: true, google: true, vercel: true },
} satisfies AppConfig;
