import { setTimeout as delay } from "node:timers/promises";

import { z } from "zod";

import { getEveEnv } from "./eve/connection-env";
import { getEveDeploymentHeaders } from "./eve/connection-options";
import { workerApi } from "./eve/worker-endpoint";

const MINIMUM_WORKFLOW_ID_LENGTH = 1;
const DEPENDENCY_TIMEOUT_MS = 4000;
const READINESS_TIMEOUT_MS = 4500;

const eveHealth = z.object({
  ok: z.literal(true),
  status: z.literal("ready"),
  workflowId: z.string().min(MINIMUM_WORKFLOW_ID_LENGTH),
});

const checkWorker = async (signal: AbortSignal): Promise<void> => {
  const url = new URL(`${workerApi}/health`, getEveEnv().EVE_INTERNAL_ORIGIN);
  const response = await fetch(url, {
    cache: "no-store",
    headers: getEveDeploymentHeaders(url),
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    throw new Error("Eve unavailable");
  }
  eveHealth.parse(await response.json());
};

export const checkReadiness = async (
  dependencies: readonly ((signal: AbortSignal) => Promise<void>)[]
): Promise<boolean> => {
  // Public readiness reveals no database, agent or credential details.
  // The shared worker must be ready before the host sends traffic to this instance.
  const timeout = new AbortController();
  const signal = AbortSignal.timeout(DEPENDENCY_TIMEOUT_MS);
  try {
    await Promise.race([
      Promise.all([
        ...dependencies.map(async (check) => {
          await check(signal);
        }),
        checkWorker(signal),
      ]),
      (async () => {
        await delay(READINESS_TIMEOUT_MS, null, { signal: timeout.signal });
        throw new Error("Readiness timed out");
      })(),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    timeout.abort();
  }
};
