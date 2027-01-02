import { setTimeout as delay } from "node:timers/promises";
import {
  boardOrigin,
  env,
  isRunning,
  production,
  runServer,
  stop,
  workerOrigin,
  workerPort,
  serveBoard,
} from "./board-server.mts";
import {
  nativeAgentWakePath,
  nativeAgentProtocolPath,
  nativeAgentRegistration,
  nativeDirectEnabled,
} from "../lib/workspace/native-agents.ts";
import { workerCli } from "./worker-cli.mts";

const startWorker = async () =>
  await runServer([
    workerCli,
    production ? "start" : "dev",
    "--host",
    "127.0.0.1",
    "--port",
    workerPort,
    ...(production ? [] : ["--no-ui"]),
  ]);

// Keep the Board coordinator and its lease timers alive across worker exits.
// Restarting Eve is safe: the SDK retains matches and claims expire in Board.
const superviseWorker = async () => {
  while (isRunning()) {
    const startedAt = Date.now();
    // eslint-disable-next-line no-await-in-loop -- At most one Eve worker runs.
    const status = await startWorker();
    if (!isRunning()) {
      return;
    }
    if (!nativeDirectEnabled()) {
      process.exitCode = status || 1;
      stop();
      return;
    }
    console.warn("Eve worker exited; restarting while Board remains running.");
    // eslint-disable-next-line no-await-in-loop -- Back off before restarting a failed worker.
    await delay(Date.now() - startedAt < 10_000 ? 5000 : 1000);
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

await serveBoard(
  superviseWorker(),
  nativeDirectEnabled() ? pullNativeMatches : undefined
);
