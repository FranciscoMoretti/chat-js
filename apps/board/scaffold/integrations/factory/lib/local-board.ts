import { resolve } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { application } from "../../../application.config.ts";

export const previewBoardName = "factory-v3";
export const factoryPrincipal = "vercel:user:local-factory-worker";
const isDevelopment = (env: NodeJS.ProcessEnv) =>
  env.NODE_ENV !== "production" && env.VERCEL !== "1";
export const isLocalBoard = (env = process.env) =>
  isDevelopment(env) && env.FACTORY_LOCAL_BOARD === "1";
export const isLocalBoardServer = (env = process.env) =>
  isDevelopment(env) && (isLocalBoard(env) || application.boardBackend === "postgres");
export const previewBoardOptions = () => ({ dir: resolve(process.env.FACTORY_BOARD_DIR ?? ".board") });

export function verifyBoardWorker(credential: string | null): boolean {
  if (!isLocalBoardServer() || !credential || !process.env.FACTORY_BOARD_SECRET) return false;
  const expected = Buffer.from(process.env.FACTORY_BOARD_SECRET);
  const actual = Buffer.from(credential);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function localFactoryOrigin(env = process.env) {
  const page = new URL(env.APP_URL ?? "http://127.0.0.1");
  if (page.protocol !== "http:" || (page.hostname !== "127.0.0.1" && page.hostname !== "localhost")) {
    throw new Error("The local Factory Board must use an HTTP loopback origin.");
  }
  if (!page.port) page.port = "3229";
  return new URL(page.origin);
}

/** The same loopback Board connection is used by the worker and the demo seed. */
export function localBoardConnection(env = process.env) {
  const page = localFactoryOrigin(env);
  const token = env.FACTORY_BOARD_SECRET;
  if (!token?.trim()) {
    throw new Error("Set FACTORY_BOARD_SECRET in .env.local before running the local Board.");
  }
  return { BOARD_URL: new URL("/api/board", page).href, BOARD_TOKEN: token };
}
