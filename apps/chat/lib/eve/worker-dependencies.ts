import { chatReadyPath } from "./chat-ready";
import { getEveEnv } from "./connection-env";
import { connectAgent, workerOrigin } from "./worker-host";
import type { WorkerChannel } from "./health";
import { checkDatabase } from "@/lib/db/health";

export const workerDependencies: Record<
  "database",
  (signal: AbortSignal) => Promise<void>
> = {
  database: checkDatabase,
};

const origin = () => workerOrigin(getEveEnv().EVE_INTERNAL_ORIGIN);

export const workerChannel: WorkerChannel | null = connectAgent
  ? {
      origin,
      configuration:
        "Set EVE_INTERNAL_ORIGIN to the separate worker and share EVE_GATEWAY_SECRET with its Chat gateway.",
      async check(signal) {
        const response = await fetch(new URL(chatReadyPath, origin()), {
          method: "POST",
          headers: {
            authorization: `Bearer ${getEveEnv().EVE_GATEWAY_SECRET}`,
          },
          signal,
          redirect: "error",
          cache: "no-store",
        });
        if (response.status !== 204) {
          throw new Error("Chat gateway unavailable.");
        }
      },
    }
  : null;
