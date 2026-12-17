import { application } from "../../../app.config";
import { githubConnector, repoChannels } from "./board/channels";
import { slackChannels, slackConnector } from "./board/slack";
import { boardName, boardService } from "./board/service";
import { channel } from "./project.ts";
import { boardDeps, liveDeps, setup } from "./setup.ts";

export async function check() {
  const deps = await liveDeps(boardDeps(boardService), { connectors: { github: githubConnector, slack: slackConnector }, repoChannels, slackChannels, slackDelivery: application.slackDelivery, board: boardName, home: channel() });
  return setup(deps);
}
