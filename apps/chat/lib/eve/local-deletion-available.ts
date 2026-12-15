import { env } from "@/lib/env";

import { resolveWorkflowWorld } from "./world-config";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const localPostgres = (url: URL): boolean =>
  ["postgres:", "postgresql:"].includes(url.protocol) &&
  loopback.has(url.hostname);

export const localDeletionAvailable = (): boolean => {
  if (resolveWorkflowWorld(env) === "vercel") {
    return false;
  }
  try {
    const world = new URL(env.WORKFLOW_POSTGRES_URL ?? "");
    const worker = new URL(env.EVE_INTERNAL_ORIGIN ?? "");
    return (
      localPostgres(world) &&
      ["http:", "https:"].includes(worker.protocol) &&
      loopback.has(worker.hostname)
    );
  } catch {
    return false;
  }
};

export const localCleanupAvailable = (): boolean => {
  if (
    env.NODE_ENV !== "development" ||
    !env.EVE_GATEWAY_SECRET ||
    !localDeletionAvailable()
  ) {
    return false;
  }
  try {
    return localPostgres(new URL(env.DATABASE_URL));
  } catch {
    return false;
  }
};
