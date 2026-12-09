import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { workerRoot } from "../lib/eve/worker-root.ts";
import { workerCli } from "./worker-cli.mts";
import { isLocalBoardServer, localBoardConnection, localFactoryOrigin, selfHostedBoard } from "../integrations/factory/lib/local-board.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const build = process.argv.includes("--build");
const production = build || process.argv.includes("--production");
const nextBin = "node_modules/next/dist/bin/next";
if (production && !selfHostedBoard) {
  throw new Error("This command requires a self-hosted Factory starter.");
}
if (build) {
  for (const [command, args, cwd] of [
    ["bun", ["run", "build"], process.cwd()],
    [process.execPath, [workerCli, "build"], workerRoot],
  ] as const) {
    const result = spawnSync(command, args, {
      cwd,
      env: { ...process.env, NODE_ENV: "production" },
      stdio: "inherit",
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
  process.exit(0);
}

const page = production ? new URL(process.env.APP_URL ?? "") : localFactoryOrigin();
const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(page.hostname);
if (production && (page.protocol !== "https:" && !(loopback && page.protocol === "http:"))) {
  throw new Error("Set APP_URL to the public HTTPS origin of your Factory Board.");
}
const hostname = production ? process.env.HOSTNAME_BIND ?? "127.0.0.1" : page.hostname;
const port = production ? process.env.PORT ?? (loopback && page.port ? page.port : "3000") : page.port;
const boardOrigin = `http://127.0.0.1:${port}`;
const workerPort = process.env.FACTORY_WORKER_PORT ?? "3230";
const workerOrigin = `http://127.0.0.1:${workerPort}`;
const devEnv: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: production ? "production" : "development",
  APP_URL: page.origin,
  EVE_INTERNAL_ORIGIN: boardOrigin,
};
if (
  (selfHostedBoard || isLocalBoardServer(devEnv)) &&
  (production || process.env.FACTORY_LOCAL_BOARD !== "1") &&
  !process.env.DATABASE_URL?.trim() &&
  !process.env.FACTORY_BOARD_DATABASE_URL?.trim()
) {
  throw new Error("Set DATABASE_URL to run the Postgres Board.");
}
if (selfHostedBoard) {
  const boardSecret = process.env.FACTORY_BOARD_SECRET;
  const workerSecret = process.env.FACTORY_WORKER_SECRET;
  if (!boardSecret || !workerSecret || boardSecret.length < 32 || workerSecret.length < 32 || boardSecret === workerSecret) {
    throw new Error("Set different FACTORY_BOARD_SECRET and FACTORY_WORKER_SECRET values, at least 32 characters each.");
  }
  if (production && !process.env.FACTORY_OWNER_EMAIL?.trim()) {
    throw new Error("Set FACTORY_OWNER_EMAIL to the Board owner’s verified account email.");
  }
}
const env: NodeJS.ProcessEnv = {
  ...devEnv,
  FACTORY_BOARD_DIR: resolve(process.env.FACTORY_BOARD_DIR ?? ".board"),
  ...(selfHostedBoard
    ? {
        BOARD_URL: `${boardOrigin}/api/board`,
        BOARD_TOKEN: process.env.FACTORY_BOARD_SECRET,
        FACTORY_BOARD_ORIGIN: boardOrigin,
      }
    : isLocalBoardServer(devEnv) ? localBoardConnection(devEnv) : {}),
  FACTORY_WORKER_ORIGIN: workerOrigin,
};
const worker = spawn(
  process.execPath,
  [workerCli, production ? "start" : "dev", "--host", "127.0.0.1", "--port", workerPort,
    ...(production ? [] : ["--no-ui"])],
  { cwd: workerRoot, stdio: "inherit", env },
);
const next = spawn(
  process.execPath,
  [nextBin, production ? "start" : "dev", "--hostname", hostname, "--port", port],
  { stdio: "inherit", env },
);
let stopping = false;
const stop = () => {
  stopping = true;
  worker.kill();
  next.kill();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
worker.once("exit", (status) => {
  if (!stopping) {
    process.exitCode = status || 1;
    next.kill();
  }
});

async function restoreBoardTimers() {
  // Opening the Board on startup re-arms pending Postgres schedules, even with no browser open.
  const deadline = AbortSignal.timeout(120_000);
  while (!deadline.aborted && next.exitCode === null) {
    try {
      const workerHealth = await fetch(`${workerOrigin}/eve/v1/health`, { signal: AbortSignal.timeout(1500) });
      if (workerHealth.status >= 500) throw new Error("Eve is still starting.");
      const status = await fetch(`${boardOrigin}/api/board/me`, {
        headers: { authorization: `Bearer ${env.BOARD_TOKEN}` },
        signal: AbortSignal.timeout(5000),
      });
      if (status.ok) {
        console.log("Factory Board is ready. Pending schedules were loaded.");
        return;
      }
    } catch {
      // The local HTTP listeners may still be starting.
    }
    await delay(500);
  }
  if (next.exitCode === null) throw new Error("Factory Board startup check timed out.");
}

if (selfHostedBoard) {
  void restoreBoardTimers().catch((error) => {
    console.error(error);
    stop();
    process.exitCode = 1;
  });
}
const [code] = await once(next, "exit");
stopping = true;
worker.kill();
process.exitCode = process.exitCode || code || 0;
