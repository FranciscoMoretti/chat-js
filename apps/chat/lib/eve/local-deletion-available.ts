import { connectAgent } from "./worker-host";
import { getEveEnv } from "./connection-env";
import { env as appEnv } from "@/lib/env";

import { resolveWorkflowWorld } from "./world-config";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const localPostgres = (url: URL): boolean =>
  ["postgres:", "postgresql:"].includes(url.protocol) &&
  loopback.has(url.hostname);

export const localDeletionAvailable = (): boolean => {
  const env = getEveEnv();
  // A connected worker must prove compatibility before Chat revokes access.
  if (connectAgent) {
    return Boolean(env.EVE_INTERNAL_ORIGIN && env.EVE_GATEWAY_SECRET);
  }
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
  const env = getEveEnv();
  if (
    connectAgent ||
    env.NODE_ENV !== "development" ||
    !env.EVE_GATEWAY_SECRET ||
    !localDeletionAvailable()
  ) {
    return false;
  }
  try {
    return localPostgres(new URL(appEnv.DATABASE_URL));
  } catch {
    return false;
  }
};
