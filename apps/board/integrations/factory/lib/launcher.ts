import { application } from "../../../app.config";
import { githubConnector, repoChannels } from "./board/channels";
import { slackChannels, slackConnector } from "./board/slack";
import { boardName, factory } from "./board/factory";
import { channel } from "./project.ts";
import { boardDeps, liveDeps, setup } from "./setup.ts";

export async function check() {
  const deps = await liveDeps(boardDeps(factory), { connectors: { github: githubConnector, slack: slackConnector }, repoChannels, slackChannels, slackDelivery: application.slackDelivery, board: boardName, home: channel() });
  return setup(deps);
}
