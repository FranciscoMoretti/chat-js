import { application } from "../../../app.config";
import { connectors, repoChannels } from "./board/channels";
import { boardName, factory, slackChannels } from "./board/factory";
import { channel } from "./project.ts";
import { boardDeps, liveDeps, setup } from "./setup.ts";

export async function check() {
  const deps = await liveDeps(boardDeps(factory), { connectors, repoChannels, slackChannels, slackDelivery: application.slackDelivery, board: boardName, home: channel() });
  return setup(deps);
}
