import type { AppConfig } from "./lib/web-config";

interface ApplicationConfig {
  slackDelivery: "board" | "eve";
  boardBackend: "managed" | "postgres";
  boardHosting: "vercel" | "self-hosted";
  dependencies: readonly ("database" | "board")[];
}

export const application: ApplicationConfig = {
  slackDelivery: "board",
  boardBackend: "managed",
  boardHosting: "vercel",
  dependencies: ["database", "board"],
};

export default {
  appName: "Board",
  appPrefix: "board",
  appDescription: "Channels, threads, and tasks for your team and agent.",
  authentication: { github: true, google: true, vercel: true },
} satisfies AppConfig;
