import { withEventDeadline } from "../board/event-backend";
import { storeCache } from "./store-cache";
import { board } from "@vercel/board";
import { local } from "@vercel/board/backend-local";
import { postgres } from "@vercel/board/backend-postgres";
import type { BlobStore } from "@vercel/board/backend-postgres";
import { randomUUID } from "node:crypto";
import { attachDatabasePool } from "@vercel/functions";
import { Client, Pool } from "pg";
import { application } from "../../app.config";
import { boardStorage } from "../board-storage";
import { boardService } from "../board/service";
import {
  boardPrincipalId,
  isLocalBoard,
  previewBoardOptions,
  usesBoardServiceAuth,
} from "../local-board";
import { channel } from "../project";
import { legacyId } from "./policy";
import { workspacePrefix } from "./membership";

// Private local and Postgres handles are never mounted as HTTP services.
// This credential stays in the process that owns the SDK handle.
export const privateCredential = randomUUID();
export const inProcess = (id: string) =>
  id === legacyId
    ? usesBoardServiceAuth()
    : isLocalBoard() || application.boardBackend === "postgres";

export const prefixFor = (id: string) => `${workspacePrefix(id, channel())}/`;

// Postgres Board ignores name. Use a separate search path, including for
// scheduled work, and put each store's attachment keys under its own root.
const postgresBackend = async (name: string) => {
  const schema = name.replaceAll("-", "_");
  const connection = new URL(
    (process.env.BOARD_DATABASE_URL?.trim() ?? "") ||
      (process.env.DATABASE_URL ?? "")
  );
  const client = new Client({ connectionString: connection.href });
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  } finally {
    await client.end();
  }
  connection.searchParams.set(
    "options",
    [connection.searchParams.get("options"), `-c search_path=${schema}`]
      .filter(Boolean)
      .join(" ")
  );
  const storage = boardStorage;
  const blob: BlobStore = {
    put: async (key, data, type) => {
      await storage.put(`${name}/${key}`, data, type);
    },
    get: async (key) => await storage.get(`${name}/${key}`),
  };
  const head = storage.head?.bind(storage);
  const uploadUrl = storage.uploadUrl?.bind(storage);
  if (head && uploadUrl) {
    blob.head = async (key) => await head(`${name}/${key}`);
    blob.uploadUrl = async (key, options) =>
      await uploadUrl(`${name}/${key}`, options);
  }
  const pool = new Pool({
    connectionString: connection.href,
    max: 3,
    idleTimeoutMillis: 1000,
  });
  // Keep the idle timer running until sockets close on suspended functions.
  // This per-workspace pool is supplied by us, outside the SDK's pool lifecycle.
  if (process.env.VERCEL === "1") {
    attachDatabasePool(pool);
  }
  // A connection proxy that strips startup options would otherwise silently
  // direct all workspaces to the public schema.
  const connect = async () => {
    const session = await pool.connect();
    try {
      const result = await session.query<{ name: string }>(
        "SELECT current_schema() AS name"
      );
      if (result.rows[0]?.name !== schema) {
        throw new Error(
          "Board requires a database connection that honors search_path."
        );
      }
      return session;
    } catch (error) {
      session.release(true);
      throw error;
    }
  };
  const backend = postgres({
    pool: {
      connect,
      query: async (text, values) => {
        const session = await connect();
        try {
          return await session.query<Record<string, unknown>>(text, values);
        } finally {
          session.release();
        }
      },
      end: async () => {
        await pool.end();
      },
    },
    blob,
    autoMigrate: true,
  });
  return {
    backend,
    close: async () => {
      try {
        await backend.close();
      } finally {
        await pool.end();
      }
    },
  };
};

const workspaceName = (id: string) => {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)) {
    throw new Error("Invalid Board workspace.");
  }
  return `chatjs-${id}`;
};

export const remoteStore = (id: string) => {
  if (id === legacyId) {
    return boardService;
  }
  const name = workspaceName(id);
  // BOARD_URL silently overrides name in the SDK. Never serve a shared remote.
  if ((process.env.BOARD_URL ?? "") !== "") {
    throw new Error("Named Boards require BOARD_URL to be unset.");
  }
  return board({ name });
};

const localBackend = () => {
  const backend = local(previewBoardOptions());
  return {
    backend,
    close: async () => {
      await backend.close();
    },
  };
};

// No watcher, webhook or external mirror on a personal workspace.
const openStore = async (id: string) => {
  const name = workspaceName(id);
  const { backend, close } = isLocalBoard()
    ? localBackend()
    : await postgresBackend(name);
  const service = board({
    name,
    backend: withEventDeadline(backend),
    basePath: "/api/board",
    url: new URL("/api/board", process.env.APP_URL).href,
    authenticate: ({ credential }) =>
      credential === privateCredential
        ? { id: boardPrincipalId, kind: "person", handle: "board" }
        : null,
  });
  return {
    fetch: async (request: Request) => await service.fetch(request),
    close,
  };
};

// At most 16 active private backends (three Postgres connections each) per process.
const privateFetch = storeCache(openStore, 16);
export const fetchLocalBoard = async (
  id: string,
  request: Request,
  revalidate?: () => Promise<Response | null>
) => {
  if (id !== legacyId) {
    return await privateFetch(id, request, revalidate);
  }
  const denied = await revalidate?.();
  return denied ?? (await boardService.fetch(request));
};
