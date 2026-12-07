import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { resolve } from "node:path";
import { application } from "../application.config.ts";
import { isLocalBoardServer, localBoardConnection, localFactoryOrigin } from "../integrations/factory/lib/local-board.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const page = localFactoryOrigin();
const devEnv: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: "development",
  APP_URL: page.origin,
  EVE_INTERNAL_ORIGIN: page.origin,
};
const localBoardServer = isLocalBoardServer(devEnv);
if (
  localBoardServer &&
  process.env.FACTORY_LOCAL_BOARD !== "1" &&
  !process.env.DATABASE_URL?.trim() &&
  !process.env.FACTORY_BOARD_DATABASE_URL?.trim()
) {
  throw new Error("Set DATABASE_URL in .env.local to run the Postgres Board.");
}
const workerPort = process.env.FACTORY_WORKER_PORT ?? "3230";
const env: NodeJS.ProcessEnv = {
  ...devEnv,
  ...(localBoardServer
    ? {
        FACTORY_BOARD_DIR: resolve(process.env.FACTORY_BOARD_DIR ?? ".board"),
        ...localBoardConnection(devEnv),
      }
    : {}),
};
const workerRoot = application.workers.factory;
const worker =
  workerRoot &&
  spawn(
    process.execPath,
    ["node_modules/eve/bin/eve.js", "dev", "--no-ui", "--port", workerPort],
    {
      cwd: workerRoot,
      stdio: "inherit",
      env,
    }
  );
const next = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    page.hostname,
    "--port",
    page.port,
  ],
  {
    stdio: "inherit",
    env: {
      ...env,
      FACTORY_WORKER_ORIGIN: worker
        ? `http://127.0.0.1:${workerPort}`
        : undefined,
    },
  }
);
const stop = () => {
  worker && worker.kill();
  next.kill();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
if (worker) worker.once("exit", () => next.kill());
const [code] = await once(next, "exit");
if (worker) worker.kill();
process.exitCode = code ?? 1;
