import { channel, projectName } from "../project.ts";

type Env = Record<string, string | undefined>;

/** Optionally sync the project's own repository into the rsi channel. */
export function ownRepo(env: Env = process.env): string | null {
  if (env.FACTORY_OWN_REPO) return env.FACTORY_OWN_REPO;
  return env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG ? `${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}` : null;
}

export const githubConnector = `github/${projectName()}`;
const own = ownRepo();

/** Each repo (`owner/name`, as GitHub writes it) and the board channel its PRs and issues come into: one per repo. */
export const repoChannels: Record<string, string> = {
  // Remove this entry to disable the default mapping.
  ...(own ? { [own]: channel("rsi") } : {}),
  // "acme/web": channel("web"),
};
