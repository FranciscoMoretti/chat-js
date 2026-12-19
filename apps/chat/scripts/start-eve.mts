import { startWorker } from "../chatjs/core/hosting/worker.mts";

startWorker(process.argv.slice(2));
