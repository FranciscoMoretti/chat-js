import { isDemoDeployment } from "./workspace/demo.ts";
import { connectAgent, workerOrigin } from "./eve/worker-host.ts";
import { serviceOrigin } from "../chatjs/shared/board/thread-protocol.ts";
import nodePath from "node:path";
import { timingSafeEqual } from "node:crypto";
import project from "../package.json" with { type: "json" };

const { backend } = project.chatjs;
if (backend !== "managed" && backend !== "postgres") {
  throw new Error("Set chatjs.backend to managed or postgres in package.json.");
}
if (
  project.chatjs.hosting !== "self-hosted" &&
  project.chatjs.hosting !== "vercel"
) {
  throw new Error(
    "Set chatjs.hosting to vercel or self-hosted in package.json."
  );
}
export const boardBackend: "managed" | "postgres" = backend;
export const selfHostedBoard = project.chatjs.hosting === "self-hosted";
export const previewBoardName = "board-local";
export const agentProfile = "agent";
export const boardPrincipalId = "vercel:user:local-board-worker";
const isDevelopment = (env: NodeJS.ProcessEnv) =>
  env.NODE_ENV !== "production" && env.VERCEL !== "1";
export const isLocalBoard = (env = process.env) =>
  isDevelopment(env) && env.BOARD_LOCAL === "1";
export const isLocalBoardServer = (env = process.env) =>
  isDevelopment(env) && (isLocalBoard(env) || boardBackend === "postgres");
export const previewBoardOptions = () => ({
  dir: nodePath.resolve(process.env.BOARD_DIR ?? ".board"),
});

export const usesBoardServiceAuth = () =>
  selfHostedBoard || isLocalBoardServer();

const matchesSecret = (credential: string | null, secret?: string): boolean => {
  if (
    credential === null ||
    credential === "" ||
    secret === undefined ||
    secret === "" ||
    (selfHostedBoard && secret.length < 32)
  ) {
    return false;
  }
  const expected = Buffer.from(secret);
  const actual = Buffer.from(credential);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

export const threadConnection = () => {
  const secret = process.env.BOARD_WORKER_SECRET;
  if (
    !connectAgent ||
    isDemoDeployment() ||
    secret === undefined ||
    secret.trim() !== secret ||
    secret.length < 32 ||
    [
      process.env.AUTH_SECRET,
      process.env.BOARD_SECRET,
      process.env.EVE_GATEWAY_SECRET,
    ].includes(secret)
  ) {
    throw new Error(
      "Connected Board requires a dedicated BOARD_WORKER_SECRET and demo mode off."
    );
  }
  return {
    secret,
    origin: workerOrigin(serviceOrigin(process.env.EVE_INTERNAL_ORIGIN)),
  };
};

export const verifyThreadWorker = (authorization: string | null) =>
  connectAgent &&
  matchesSecret(authorization, `Bearer ${threadConnection().secret}`);

export const verifyBoardWorker = (credential: string | null) =>
  usesBoardServiceAuth() && matchesSecret(credential, process.env.BOARD_SECRET);

export const boardWorkerSecret = () =>
  (process.env.BOARD_WORKER_SECRET ?? "") ||
  (!selfHostedBoard && isLocalBoardServer()
    ? process.env.BOARD_SECRET
    : undefined);

export const verifyBoardWake = (credential: string | null) =>
  usesBoardServiceAuth() && matchesSecret(credential, boardWorkerSecret());

export const localBoardOrigin = (env = process.env) => {
  const page = new URL(env.APP_URL ?? "http://127.0.0.1");
  if (
    page.protocol !== "http:" ||
    (page.hostname !== "127.0.0.1" && page.hostname !== "localhost")
  ) {
    throw new Error("The local Board must use an HTTP loopback origin.");
  }
  if (!page.port) {
    page.port = "3229";
  }
  return new URL(page.origin);
};

/** The same loopback Board connection is used by the worker and the demo seed. */
export const localBoardConnection = (env = process.env) => {
  const page = localBoardOrigin(env);
  const token = env.BOARD_SECRET;
  if ((token?.trim() ?? "") === "") {
    throw new Error(
      "Set BOARD_SECRET in .env.local before running the local Board."
    );
  }
  return { BOARD_URL: new URL("/api/board", page).href, BOARD_TOKEN: token };
};
