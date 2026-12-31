import { connectAgent } from "../lib/eve/worker-host.ts";
import { threadPath } from "../chatjs/shared/board/thread-protocol.ts";
import { createRequire } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import nodePath from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  nativeAgentWakePath,
  nativeAgentProtocolPath,
  nativeAgentRegistration,
  nativeDirectEnabled,
} from "../lib/workspace/native-agents.ts";
import { workerCli } from "./worker-cli.mts";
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
const startWorker = () =>
  spawn(
    process.execPath,
    [
      workerCli,
      production ? "start" : "dev",
      "--host",
      "127.0.0.1",
      "--port",
      workerPort,
      ...(production ? [] : ["--no-ui"]),
    ],
    { stdio: "inherit", detached, env }
  );
let worker = remote ? undefined : startWorker();
const next = spawn(
  process.execPath,
  [
    nextBin,
    production ? "start" : "dev",
    "--hostname",
    hostname,
    "--port",
    port,
  ],
  { stdio: "inherit", detached, env }
);
const signalChild = (
  child: ReturnType<typeof startWorker>,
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
const signalChildren = (signal: NodeJS.Signals) => {
  if (worker) {
    signalChild(worker, signal);
  }
  signalChild(next, signal);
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
// Keep the Board coordinator and its lease timers alive across worker exits.
// Restarting Eve is safe: the SDK retains matches and claims expire in Board.
const superviseWorker = async () => {
  while (worker && isRunning()) {
    const startedAt = Date.now();
    // eslint-disable-next-line no-await-in-loop -- At most one Eve worker runs.
    await once(worker, "exit");
    if (stopping) {
      return;
    }
    const status = worker.exitCode ?? 1;
    if (!nativeDirectEnabled()) {
      process.exitCode = status || 1;
      stop();
      return;
    }
    signalChild(worker, "SIGKILL");
    console.warn("Eve worker exited; restarting while Board remains running.");
    // eslint-disable-next-line no-await-in-loop -- Back off before restarting a failed worker.
    await delay(Date.now() - startedAt < 10_000 ? 5000 : 1000);
    if (!stopping) {
      worker = startWorker();
    }
  }
};
const monitorNext = async () => {
  await once(next, "exit");
  if (!stopping) {
    process.exitCode = next.exitCode ?? 1;
    stop();
  }
};
const closed = [superviseWorker(), monitorNext()];

const restoreBoardTimers = async () => {
  // Open the Board on startup so its backend is ready before worker delivery.
  const deadline = AbortSignal.timeout(120_000);
  const running = () =>
    !stopping && !deadline.aborted && next.exitCode === null;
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
  if (!stopping && next.exitCode === null) {
    throw new Error("Board startup check timed out.");
  }
};

// The self-hosted match API has durable pull semantics but no webhook.
// Keep the transport loop in the existing supervisor; Eve owns claim processing.
const wakeNative = async () =>
  await fetch(`${workerOrigin}${nativeAgentWakePath}/wake`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
  });
const pullNativeMatches = async () => {
  await restoreBoardTimers();
  const registered = await fetch(
    `${boardOrigin}${nativeAgentProtocolPath}/watchers`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.BOARD_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(nativeAgentRegistration()),
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (!registered.ok) {
    throw new Error(`Native Board registration failed (${registered.status}).`);
  }
  // A running Eve process may still be restoring its compiled mount after a
  // restart. Retry transport/server failures, surface an invalid mount, and
  // keep the coordinator alive through the retry window.
  let ready = false;
  let failedSince = Date.now();
  while (isRunning()) {
    let response: Response | null = null;
    try {
      // eslint-disable-next-line no-await-in-loop -- Drain matches serially through Eve.
      response = await wakeNative();
    } catch {
      // Transport failures are expected while the worker restarts.
    }
    if (response?.ok === true) {
      if (!ready) {
        console.log("Native Board agents are ready.");
      }
      ready = true;
      failedSince = Date.now();
    } else {
      if (ready) {
        console.warn("Native Board wake unavailable; retrying.");
      }
      ready = false;
      if (Date.now() - failedSince > 120_000) {
        throw new Error(
          `Native Board wake endpoint unavailable (${response?.status ?? "transport"}). Check the installed Board agent runtime.`
        );
      }
    }
    // eslint-disable-next-line no-await-in-loop -- Native local wakes are polled.
    await delay(1000);
  }
};

const runNativeAgents = async () => {
  try {
    await pullNativeMatches();
  } catch (error) {
    console.error(error);
    stop();
    process.exitCode = 1;
  }
};
if (nativeDirectEnabled()) {
  void runNativeAgents();
}
if (selfHostedBoard && !nativeDirectEnabled()) {
  try {
    await restoreBoardTimers();
  } catch (error) {
    console.error(error);
    stop();
    process.exitCode = 1;
  }
}
await Promise.all(closed);
// Neither CLI can reap a grandchild that has outlived it.
if (detached) {
  signalChildren("SIGKILL");
}
