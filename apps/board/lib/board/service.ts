import { withEventDeadline } from "./event-backend.ts";
import { isDemoDeployment } from "../workspace/demo.ts";
import { createBoardBackend } from "../../hosting/backend.ts";
import { authenticateParticipant } from "./connections.ts";
import { sync } from "./sync.ts";
import { board } from "@vercel/board";
import type { BoardOptions } from "@vercel/board";
import { boardStorage } from "../board-storage.ts";
import {
  boardPrincipalId,
  isLocalBoard,
  selfHostedBoard,
  usesBoardServiceAuth,
  previewBoardName,
  previewBoardOptions,
  verifyBoardWorker,
} from "../local-board.ts";
import { application } from "../../app.config.ts";
import {
  managedBoard,
  nativeAgentWakePath,
  nativeAgentsEnabled,
} from "../workspace/native-agents.ts";
import { handoff } from "./managed-matches.ts";
import { ORIGIN, WATCHER, ownToken } from "./identity.ts";
import { getDb } from "../db/client.ts";
import { dispatchBoardWake } from "../dispatch-wake.ts";
import { deliverWake, wakeAgent } from "./wake.ts";
import { channel } from "../project.ts";

/** What the agent hears: every message in the workspace channels, the one named for its project and the ones under it. */
export const hears = `${channel()}/`;

/** Managed production uses the team's default board. Managed previews use their own name. */
const localMode = isLocalBoard();
const { backend, name, scheduler } = createBoardBackend({
  backend: application.boardBackend,
  selfHosted: selfHostedBoard,
  preview: localMode
    ? { ...previewBoardOptions(), name: previewBoardName }
    : undefined,
  storage: boardStorage,
});
export { scheduler };
export const boardName =
  (application.boardBackend === "postgres" && !localMode) ||
  process.env.VERCEL_ENV === "production"
    ? null
    : "board-dev";

export const wakeScope = JSON.stringify([
  application.boardBackend,
  channel(),
  name,
]);
export const sendWake = dispatchBoardWake(
  () => getDb().$client,
  wakeScope,
  deliverWake
);

const wakeManagedAgents = async () => {
  const token = await ownToken();
  if (token === null || token === "") {
    throw new Error("Missing Board runtime identity.");
  }
  const response = await fetch(new URL(`${nativeAgentWakePath}/wake`, ORIGIN), {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "x-vercel-trusted-oidc-idp-token": token },
  });
  if (!response.ok) {
    throw new Error("Board agent wake failed.");
  }
};

const options = {
  ...(name !== undefined && name !== null && name !== "" ? { name } : {}),
  ...(usesBoardServiceAuth()
    ? {
        url:
          selfHostedBoard &&
          process.env.APP_URL !== undefined &&
          process.env.APP_URL !== ""
            ? new URL("/api/board", process.env.APP_URL).href
            : process.env.BOARD_URL,
        authenticate: async ({ credential }: { credential: string | null }) => {
          if (verifyBoardWorker(credential)) {
            return {
              id: boardPrincipalId,
              kind: "person" as const,
              handle: "board",
            };
          }
          const participant = await authenticateParticipant(credential);
          return participant?.identity ?? null;
        },
      }
    : {}),
  basePath: "/api/board",
  sync,
  watch: {
    ...(managedBoard() && nativeAgentsEnabled()
      ? {
          named: {
            tail: hears,
            run: async ({ event, board: handle }) => {
              const { message } = event;
              if (!message || message.deleted) {
                return;
              }
              const { principal } = await handle.me();
              if (event.type === "message.posted") {
                if (
                  message.by.principal !== principal ||
                  message.by.profile?.startsWith("m-") !== true ||
                  !(message.re !== null || message.text.includes("@"))
                ) {
                  return;
                }
              } else if (!(
                event.type.startsWith("task.") &&
                message.task?.owner === principal &&
                message.task?.for?.startsWith(`${principal}+agent-`) === true
              )) {
                return;
              }
              await handoff(getDb().$client, ORIGIN, event, wakeManagedAgents);
            },
          },
        }
      : {}),
    // The watcher and agent have separate profiles. Board suppresses the watcher’s own writes.
    [WATCHER]: {
      tail: hears,
      run: async (context) => {
        if (!isDemoDeployment()) {
          await wakeAgent(context, sendWake);
        }
      },
    },
  },
} satisfies BoardOptions;

export const boardService = backend
  ? board({ ...options, backend: withEventDeadline(backend) })
  : board(options);
