import { z } from "zod";

import { getEveEnv } from "./connection-env";
import { getEveDeploymentHeaders } from "./deployment-headers";
import { workerOrigin } from "./worker-host";
import { workerApi } from "./worker-endpoint";

import { workerChannel } from "./worker-dependencies";

export interface WorkerChannel {
  origin: () => string;
  configuration: string;
  check: (signal: AbortSignal) => Promise<void>;
}

const MINIMUM_WORKFLOW_ID_LENGTH = 1;
const eveHealth = z.object({
  ok: z.literal(true),
  status: z.literal("ready"),
  workflowId: z.string().min(MINIMUM_WORKFLOW_ID_LENGTH),
});

export const checkWorker = async (signal: AbortSignal): Promise<void> => {
  const url = new URL(
    `${workerApi}/health`,
    workerChannel?.origin() ?? workerOrigin(getEveEnv().EVE_INTERNAL_ORIGIN)
  );
  const response = await fetch(url, {
    cache: "no-store",
    ...(!workerChannel && { headers: getEveDeploymentHeaders(url) }),
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    throw new Error("Eve unavailable");
  }
  eveHealth.parse(await response.json());
  await workerChannel?.check(signal);
};
