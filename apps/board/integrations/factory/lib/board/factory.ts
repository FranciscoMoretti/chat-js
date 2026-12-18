import { createBoardBackend } from "../../hosting/backend.ts";
import { createBoardSync } from "../../hosting/sync.ts";
import { board } from "@vercel/board";
import type { BoardOptions } from "@vercel/board";
import { fixtureSlack } from "../fixture-slack.ts";
import { boardStorage } from "../board-storage.ts";
import {
  factoryPrincipal,
  isLocalBoard,
  isLocalBoardServer,
  selfHostedBoard,
  usesBoardServiceAuth,
  previewBoardName,
  previewBoardOptions,
  verifyBoardWorker,
} from "../local-board.ts";
import { application } from "../../../../app.config.ts";
import { WATCHER } from "./identity.ts";
import { runtimeDatabase } from "../../../../lib/db/runtime-client.ts";
import { dispatchBoardWake } from "../dispatch-wake.ts";
import { deliverWake, wakeAgent } from "./wake.ts";
import { channel } from "../project.ts";
import {
  connectors,
  repoChannels,
  slackChannels as configuredSlackChannels,
} from "./channels.ts";
import { appLogin, withoutForksOrOwn } from "./github.ts";

// The installed backend keeps the Board data. This mount owns its sync and watcher.

/** Which repos and Slack channels come in, and where, and which channels reach which services: channels.ts is the file to edit. */
export const slackChannels =
  application.slackDelivery === "board" ? configuredSlackChannels : {};

/** What the agent hears: every message in this factory's channels, the one named for its project and the ones under it. */
export const hears = `${channel()}/`;

/** Managed production uses the team's default board. Managed previews use their own name. */
const localMode = isLocalBoard();
const localServer = isLocalBoardServer();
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
    : "factory-dev";

const sendWake = dispatchBoardWake(
  () => runtimeDatabase().$client,
  JSON.stringify([application.boardBackend, channel(), name]),
  deliverWake
);

const hostedMode = localServer ? "preview" : "managed";
const options = {
  ...(name !== null && name !== "" ? { name } : {}),
  ...(usesBoardServiceAuth()
    ? {
        url:
          selfHostedBoard &&
          process.env.APP_URL !== undefined &&
          process.env.APP_URL !== ""
            ? new URL("/api/board", process.env.APP_URL).href
            : process.env.BOARD_URL,
        authenticate: ({ credential }: { credential: string | null }) =>
          verifyBoardWorker(credential)
            ? {
                id: factoryPrincipal,
                kind: "person" as const,
                handle: "factory",
              }
            : null,
      }
    : {}),
  basePath: "/api/board",
  sync: createBoardSync({
    mode: selfHostedBoard ? "self-hosted" : hostedMode,
    slackDelivery: application.slackDelivery,
    connectors,
    repositories: (login) => withoutForksOrOwn(repoChannels, login),
    githubLogin: appLogin(connectors.github),
    slackChannels,
    fixtureSlack,
  }),
  watch: {
    // A watcher writes as a profile named for its ID, and the agent as the deployment itself: the
    // board never wakes a watcher for its own writes, so this way the agent's check-ins reach it.
    [WATCHER]: {
      tail: hears,
      run: async (context) => {
        await wakeAgent(context, sendWake);
      },
    },
  },
} satisfies BoardOptions;

export const factory = backend
  ? board({ ...options, backend })
  : board(options);
