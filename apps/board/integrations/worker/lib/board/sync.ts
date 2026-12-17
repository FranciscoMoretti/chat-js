import { githubSync } from "./github.ts";
import { slackSync } from "./slack.ts";

export const boardSync = (mode: "managed" | "preview" | "self-hosted") => ({
  ...githubSync(mode),
  ...slackSync(mode),
});
