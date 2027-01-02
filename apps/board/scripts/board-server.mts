import { connectAgent } from "../lib/eve/worker-host.ts";
import { threadPath } from "../chatjs/shared/board/thread-protocol.ts";
import { createRequire } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import nodePath from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  isLocalBoardServer,
  localBoardConnection,
  threadConnection,
  localBoardOrigin,
  selfHostedBoard,
} from "../lib/local-board.ts";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const build = process.argv.includes("--build");
const production = build || process.argv.includes("--production");
const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next");
if (production && !selfHostedBoard) {
  throw new Error("This command requires a self-hosted Board starter.");
}
if (build) {
  const result = spawnSync("bun", ["run", "build"], {
    env: { ...process.env, NODE_ENV: "production" },
    stdio: "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  process.exit(result.status ?? 1);
}

const page = production
  ? new URL(process.env.APP_URL ?? "")
  : localBoardOrigin();
const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(page.hostname);
if (
  production &&
  page.protocol !== "https:" &&
  !(loopback && page.protocol === "http:")
) {
  throw new Error("Set APP_URL to the public HTTPS origin of your Board.");
}
const hostname = production
  ? (process.env.HOSTNAME_BIND ?? "127.0.0.1")
  : page.hostname;
const port = production
  ? (process.env.PORT ?? (loopback && page.port ? page.port : "3000"))
  : page.port;
const boardOrigin = production ? `http://127.0.0.1:${port}` : page.origin;
const workerPort = process.env.WORKER_PORT ?? "3230";
const remote = connectAgent ? threadConnection() : undefined;
const workerOrigin = remote?.origin ?? `http://127.0.0.1:${workerPort}`;
const devEnv: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: production ? "production" : "development",
  APP_URL: page.origin,
  EVE_INTERNAL_ORIGIN: remote?.origin ?? boardOrigin,
};
if (
  (selfHostedBoard || isLocalBoardServer(devEnv)) &&
  (production || process.env.BOARD_LOCAL !== "1") &&
  (process.env.DATABASE_URL?.trim() ?? "") === "" &&
  (process.env.BOARD_DATABASE_URL?.trim() ?? "") === ""
) {
  throw new Error("Set DATABASE_URL to run the Postgres Board.");
}
if (selfHostedBoard) {
  const boardSecret = process.env.BOARD_SECRET;
  const workerSecret = process.env.BOARD_WORKER_SECRET;
  if (
    boardSecret === undefined ||
    workerSecret === undefined ||
    boardSecret.length < 32 ||
    workerSecret.length < 32 ||
    boardSecret === workerSecret
  ) {
    throw new Error(
      "Set different BOARD_SECRET and BOARD_WORKER_SECRET values, at least 32 characters each."
    );
  }
}
const localConnection =
  isLocalBoardServer(devEnv) && !selfHostedBoard
    ? localBoardConnection(devEnv)
    : {};
const env: NodeJS.ProcessEnv = {
  ...devEnv,
  BOARD_DIR: nodePath.resolve(process.env.BOARD_DIR ?? ".board"),
  ...(selfHostedBoard
    ? {
        BOARD_URL: `${boardOrigin}/api/board`,
        BOARD_TOKEN: process.env.BOARD_SECRET,
        BOARD_ORIGIN: boardOrigin,
      }
    : localConnection),
  WORKER_ORIGIN: workerOrigin,
};
// The EVE and Next CLIs both launch child processes. Own each process group so
// a stopped CLI cannot leave its server running on the next launch.
const detached = process.platform !== "win32";
const signalChild = (
  child: ReturnType<typeof spawn>,
  signal: NodeJS.Signals
) => {
  if (!detached || child.pid === undefined) {
    child.kill(signal);
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    // A process group disappears as soon as its last server exits.
    if (!(
      error instanceof Error &&
      "code" in error &&
      error.code === "ESRCH"
    )) {
      throw error;
    }
  }
};
const servers = new Set<ReturnType<typeof spawn>>();
export const runServer = async (args: string[]) => {
  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    detached,
    env,
  });
  servers.add(child);
  try {
    await once(child, "exit");
    return child.exitCode ?? 1;
  } finally {
    if (detached) {
      signalChild(child, "SIGKILL");
    }
    servers.delete(child);
  }
};

const signalChildren = (signal: NodeJS.Signals) => {
  for (const child of servers) {
    signalChild(child, signal);
  }
};
let stopping = false;
const isRunning = () => !stopping;
const stop = () => {
  if (stopping) {
    return;
  }
  stopping = true;
  signalChildren("SIGTERM");
  setTimeout(() => {
    signalChildren("SIGKILL");
  }, 5000).unref();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
const monitorNext = async () => {
  const code = await runServer([
    nextBin,
    production ? "start" : "dev",
    "--hostname",
    hostname,
    "--port",
    port,
  ]);
  if (!stopping) {
    process.exitCode = code;
    stop();
  }
};
const restoreBoardTimers = async () => {
  // Open the Board on startup so its backend is ready before worker delivery.
  const deadline = AbortSignal.timeout(120_000);
  const running = () => !stopping && !deadline.aborted;
  while (running()) {
    try {
      // eslint-disable-next-line no-await-in-loop -- Probe until the worker starts.
      const workerHealth = await fetch(
        remote
          ? `${workerOrigin}${threadPath}/ready`
          : `${workerOrigin}/eve/v1/health`,
        {
          ...(remote && {
            method: "POST",
            redirect: "error",
            headers: { authorization: `Bearer ${remote.secret}` },
          }),
          signal: AbortSignal.timeout(1500),
        }
      );
      if (!workerHealth.ok) {
        throw new Error("Eve is still starting.");
      }
      // eslint-disable-next-line no-await-in-loop -- Board needs a running worker before it can restore timers.
      const status = await fetch(`${boardOrigin}/api/board/me`, {
        headers: { authorization: `Bearer ${env.BOARD_TOKEN}` },
        signal: AbortSignal.timeout(5000),
      });
      if (status.ok) {
        console.log("Board is ready.");
        return;
      }
    } catch {
      // The local HTTP listeners may still be starting.
    }
    // eslint-disable-next-line no-await-in-loop -- Bound startup polling.
    await delay(500);
  }
  if (!stopping) {
    throw new Error("Board startup check timed out.");
  }
};

export const serveBoard = async (
  supervisor?: Promise<void>,
  onReady?: () => Promise<void>
) => {
  const closed = monitorNext();
  if (selfHostedBoard || onReady) {
    try {
      await restoreBoardTimers();
      if (isRunning()) {
        await onReady?.();
      }
    } catch (error) {
      console.error(error);
      stop();
      process.exitCode = 1;
    }
  }
  await Promise.all([closed, supervisor]);
};

export {
  boardOrigin,
  env,
  isRunning,
  production,
  stop,
  workerOrigin,
  workerPort,
};

if (import.meta.main) {
  if (!remote) {
    throw new Error(
      "Use the bundled Board launcher to start the local worker."
    );
  }
  await serveBoard();
}
