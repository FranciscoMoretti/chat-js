import { createSlackAdapter } from "@chat-adapter/slack";
import { directGitHubAdapter, directGitHubConfig } from "../../../../lib/direct-github.ts";
import { board, type BoardOptions } from "@vercel/board";
import { fixtureSlack } from "../../../../lib/fixture-slack.ts";
import { local } from "@vercel/board/backend-local";
import { postgres } from "@vercel/board/backend-postgres";
import { boardStorage } from "../../../../lib/board-storage.ts";
import { vercelQueues } from "@vercel/board/backend-postgres/scheduler-vercel";
import { factoryPrincipal, isLocalBoard, isLocalBoardServer, selfHostedBoard, usesBoardServiceAuth, previewBoardName, previewBoardOptions, verifyBoardWorker } from "../../../../lib/local-board.ts";
import { application } from "../../../../../../application.config.ts";
import { github, repos } from "@vercel/board/sync-github";
import { channels, slack } from "@vercel/board/sync-slack";
import { WATCHER } from "../../../../agent/lib/identity.ts";
import { runtimeDatabase } from "../../../../../../lib/db/runtime-client.ts";
import { dispatchBoardWake } from "../../../../lib/dispatch-wake.ts";
import { deliverWake, wakeAgent } from "../../../../agent/lib/wake.ts";
import { channel, projectName } from "../../../../lib/project.ts";
import { repoChannels, serviceChannels, slackChannels } from "./channels.ts";
import { appLogin, withoutForksOrOwn } from "./github.ts";

// The installed backend keeps the Board data. This mount owns its sync and watcher.

/** Which repos and Slack channels come in, and where, and which channels reach which services: channels.ts is the file to edit. */
export { repoChannels, serviceChannels, slackChannels };

/** This factory's Vercel Connect connectors, named for its Vercel project: a team has one connector per name. */
export const connectors = { github: `github/${projectName()}`, slack: `slack/${projectName()}` };

/** What the agent hears: every message in this factory's channels, the one named for its project and the ones under it. */
export const hears = `${channel()}/`;

/** Managed production uses the team's default board. Managed previews use their own name. */
const localMode = isLocalBoard();
const postgresMode = application.boardBackend === "postgres" && !localMode;
export const boardName = postgresMode || process.env.VERCEL_ENV === "production" ? null : "factory-dev";
export const scheduler = postgresMode && !selfHostedBoard && process.env.VERCEL === "1"
  ? vercelQueues({ topic: "factory-board" })
  : undefined;
function boardDatabaseUrl() {
  const override = process.env.FACTORY_BOARD_DATABASE_URL?.trim();
  if (override) return override;
  const appDatabase = process.env.DATABASE_URL?.trim();
  if (!appDatabase) return "";
  const url = new URL(appDatabase);
  const options = url.searchParams.get("options");
  url.searchParams.set("options", [options, "-c search_path=factory_board"].filter(Boolean).join(" "));
  return url.href;
}

const backend = localMode
  ? local(previewBoardOptions())
  : postgresMode
    ? postgres({
        connectionString: boardDatabaseUrl(),
        blob: boardStorage,
        scheduler,
        autoMigrate: true,
      })
    : undefined;
const localServer = isLocalBoardServer();
const name = localMode ? previewBoardName : boardName;

const sendWake = dispatchBoardWake(() => runtimeDatabase().$client, JSON.stringify([application.boardBackend, channel(), name]), deliverWake);

function selfHostedSync() {
  const config = directGitHubConfig();
  const botToken = process.env.FACTORY_SLACK_BOT_TOKEN;
  const signingSecret = process.env.FACTORY_SLACK_SIGNING_SECRET;
  return {
    ...(config && {
      github: github({ adapter: directGitHubAdapter(config) },
        repos(withoutForksOrOwn(repoChannels, async () => `${config.slug}[bot]`))),
    }),
    ...(botToken && signingSecret
      ? { slack: slack({ adapter: createSlackAdapter({ botToken, signingSecret }), join: true }, channels(slackChannels)) }
      : fixtureSlack()),
  };
}

const options = {
  ...(name ? { name } : {}),
  ...(usesBoardServiceAuth() ? {
    url: selfHostedBoard && process.env.APP_URL
      ? new URL("/api/board", process.env.APP_URL).href
      : process.env.BOARD_URL,
    authenticate: ({ credential }: { credential: string | null }) =>
      verifyBoardWorker(credential)
        ? { id: factoryPrincipal, kind: "person" as const, handle: "factory" }
        : null,
  } : {}),
  basePath: "/api/board",
  sync: selfHostedBoard ? selfHostedSync() : localServer ? fixtureSlack() : {
    // Nothing goes back to GitHub: the agent comments there itself, with gh.
    github: github(connectors.github, repos(withoutForksOrOwn(repoChannels, appLogin(connectors.github)))),
    // join: vb sources slack join <channel> adds the app to a public channel when someone asks.
    slack: slack({ adapter: connectors.slack, join: true }, channels(slackChannels)),
  },
  watch: {
    // A watcher writes as a profile named for its ID, and the agent as the deployment itself: the
    // board never wakes a watcher for its own writes, so this way the agent's check-ins reach it.
    [WATCHER]: { tail: hears, run: (context) => wakeAgent(context, sendWake) },
  },
} satisfies BoardOptions;

export const factory = backend ? board({ ...options, backend }) : board(options);
