import { startWorker } from "../chatjs/core/hosting/worker.mts";
import { workerRoot } from "../lib/eve/worker-root.ts";

startWorker(workerRoot, process.argv.slice(2));
