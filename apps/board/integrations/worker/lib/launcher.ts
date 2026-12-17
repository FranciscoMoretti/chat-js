import { githubConnector, repoChannels } from "./board/channels";
import { slackMirror } from "./board/sync";
import { boardName, boardService } from "./board/service";
import { channel } from "./project.ts";
import { boardDeps, liveDeps, setup } from "./setup.ts";

export const { connector: slackConnector, channels: slackChannels } =
  slackMirror ?? { connector: null, channels: {} };

export async function check() {
  const deps = await liveDeps(boardDeps(boardService), { connectors: { github: githubConnector, slack: slackConnector }, repoChannels, slackChannels, board: boardName, home: channel() });
  return setup(deps);
}
