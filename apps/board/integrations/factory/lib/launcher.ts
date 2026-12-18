import { application } from "../../../app.config";
import { connectors, repoChannels } from "./board/channels";
import { boardName, factory, slackChannels } from "./board/factory";
import { channel } from "./project.ts";
import { boardDeps, liveDeps, setup } from "./setup.ts";

export const check = async () => {
  const deps = await liveDeps(boardDeps(factory), {
    connectors,
    repoChannels,
    slackChannels,
    slackDelivery: application.slackDelivery,
    board: boardName,
    home: channel(),
  });
  return await setup(deps);
};
