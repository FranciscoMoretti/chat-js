import { isLocalBoardServer, selfHostedBoard } from "../local-board.ts";
import { githubSync } from "./github.ts";
import { slackSync } from "./slack.ts";

export { verifyGitHubWriter } from "./github-access.ts";
export { slackMirror } from "./slack.ts";

const hostedMode = isLocalBoardServer() ? "preview" : "managed";
const mode = selfHostedBoard ? "self-hosted" : hostedMode;
export const sync = {
  ...githubSync(mode),
  ...slackSync(mode),
};
