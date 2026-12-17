import { isLocalBoardServer, selfHostedBoard } from "../local-board.ts";
import { githubSync } from "./github.ts";
import { slackSync } from "./slack.ts";
export { slackMirror } from "./slack.ts";

const mode = selfHostedBoard ? "self-hosted" : isLocalBoardServer() ? "preview" : "managed";
export const sync = {
  ...githubSync(mode),
  ...slackSync(mode),
};
