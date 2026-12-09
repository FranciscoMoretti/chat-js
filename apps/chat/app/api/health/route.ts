import { setTimeout as delay } from "node:timers/promises";

import { z } from "zod";

import { application } from "@/application.config";
import { env } from "@/lib/env";
import { getEveDeploymentHeaders } from "@/lib/eve/connection-options";
import { workerApi } from "@/lib/eve/worker-endpoint";
import { workerDependencies } from "@/lib/eve/worker-dependencies";

const MINIMUM_WORKFLOW_ID_LENGTH = 1;
const DEPENDENCY_TIMEOUT_MS = 4000;
const READINESS_TIMEOUT_MS = 4500;

const eveHealth = z.object({
  ok: z.literal(true),
  status: z.literal("ready"),
  workflowId: z.string().min(MINIMUM_WORKFLOW_ID_LENGTH),
});

const checkWorker = async (signal: AbortSignal): Promise<void> => {
  const url = new URL(`${workerApi}/health`, env.EVE_INTERNAL_ORIGIN);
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

export const GET = async (): Promise<Response> => {
  // Public readiness reveals no database, agent or credential details.
  // The shared worker must be ready before the host sends traffic to this instance.
  const timeout = new AbortController();
  const signal = AbortSignal.timeout(DEPENDENCY_TIMEOUT_MS);
  try {
    await Promise.race([
      Promise.all([
        ...application.dependencies.map(async (name) => {
          await workerDependencies[name](signal);
        }),
        checkWorker(signal),
      ]),
      (async () => {
        await delay(READINESS_TIMEOUT_MS, null, { signal: timeout.signal });
        throw new Error("Readiness timed out");
      })(),
    ]);
    return Response.json(
      { status: "ready" },
      { headers: { "cache-control": "no-store" } }
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { headers: { "cache-control": "no-store" }, status: 503 }
    );
  } finally {
    timeout.abort();
  }
};
