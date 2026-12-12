import { resolveWorkerCli } from "../chatjs/core/hosting/worker.mts";
import { workerRoot } from "../lib/eve/worker-root.ts";

export const workerCli = resolveWorkerCli(workerRoot);
