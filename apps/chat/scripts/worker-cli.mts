import { createRequire } from "node:module";
import path from "node:path";
import { workerRoot } from "../lib/eve/worker-root.ts";

const fromWorker = createRequire(path.resolve(workerRoot, "package.json"));
export const workerCli = path.join(
  path.dirname(fromWorker.resolve("eve/package.json")),
  "bin/eve.js"
);
