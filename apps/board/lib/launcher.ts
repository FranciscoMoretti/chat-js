import { getVercelOidcToken } from "@vercel/oidc";
import { getToken } from "@vercel/connect";
import { gateway } from "ai";
import { readFileSync } from "node:fs";
import nodePath from "node:path";
import { usesVercelGateway } from "./gateway.ts";
import { githubConnector, repoChannels } from "./board/channels";
import { slackMirror } from "./board/sync";
import { boardName, boardService } from "./board/service";
import { channel } from "./project.ts";
import type { Deps, Synced } from "./setup.ts";
import { boardDeps, setup } from "./setup.ts";

export const { connector: slackConnector, channels: slackChannels } =
  slackMirror ?? { connector: null, channels: {} };

const liveDeps = (
  board: Pick<Deps, "me" | "messages">,
  synced: Synced
): Deps => ({
  env: process.env,
  synced,
  fetch,
  oidc: getVercelOidcToken,
  connect: async (connector, scope) =>
    await getToken(connector, {
      subject: { type: "app" },
      ...(scope ? { authorizationDetails: scope } : {}),
    }),
  ...(usesVercelGateway
    ? {
        credits: async () => {
          const { balance } = await gateway.getCredits();
          return Number(balance);
        },
      }
    : {}),
  me: board.me,
  messages: board.messages,
  // next.config.ts keeps the files the launcher links to in every route's function.
  source: (file): string | undefined => {
    try {
      return readFileSync(nodePath.join(process.cwd(), file), "utf-8");
    } catch {
      // The deployed source is optional.
    }
    return undefined;
  },
});

export const check = async () => {
  const deps = liveDeps(boardDeps(boardService), {
    connectors: { github: githubConnector, slack: slackConnector },
    repoChannels,
    slackChannels,
    board: boardName,
    home: channel(),
  });
  return await setup(deps);
};
