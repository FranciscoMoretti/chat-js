import { channel, projectName } from "../project.ts";

type Env = Record<string, string | undefined>;

/** Optionally sync the project's own repository into the rsi channel. */
export const ownRepo = (env: Env = process.env): string | null => {
  if (env.BOARD_OWN_REPO !== undefined && env.BOARD_OWN_REPO !== "") {
    return env.BOARD_OWN_REPO;
  }
  return (env.VERCEL_GIT_REPO_OWNER ?? "") !== "" &&
    (env.VERCEL_GIT_REPO_SLUG ?? "") !== ""
    ? `${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}`
    : null;
};

export const githubConnector = `github/${projectName()}`;
const own = ownRepo();

/** Each repo (`owner/name`, as GitHub writes it) and the board channel its PRs and issues come into: one per repo. */
export const repoChannels: Record<string, string> =
  own === null ? {} : { [own]: channel("rsi") };
