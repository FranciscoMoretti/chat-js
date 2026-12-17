type Env = Record<string, string | undefined>;

/** This factory's own repo, on a deployment from Git: null anywhere else. */
export function ownRepo(env: Env = process.env): string | null {
  if (env.FACTORY_OWN_REPO) return env.FACTORY_OWN_REPO;
  return env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG ? `${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}` : null;
}

/** Channel mappings bound repository access. Only the SDK sets a root's origin. */
export function threadRepos(
  root: { channel: string; deleted?: boolean; origin?: { thread?: string | null } | null } | null,
  channels: Readonly<Record<string, string>>,
): string[] {
  if (!root || root.deleted || !root.channel) return [];
  const mapped = Object.keys(channels).filter(repo => channels[repo] === root.channel);
  if (!root.origin || root.origin.thread?.startsWith("slack:")) return mapped;
  // A GitHub import can reach only its original repository in this channel.
  // Unknown and malformed external origins grant no access.
  const source = root.origin.thread?.match(/^github:([^/:]+\/[^/:]+):\d+(?::|$)/i)?.[1]?.toLowerCase();
  return mapped.filter(repo => repo.toLowerCase() === source);
}

/**
 * What Connect needs to mint a GitHub token for `repos` alone, and with `permissions` (like
 * `contents:write`), only those. A token covers one org: the first repo's.
 */
export function githubScope(repos: string[], permissions?: string[]) {
  const org = repos[0]?.split("/")[0];
  if (!org) return null;
  const repositories = repos.filter((repo) => repo.split("/")[0] === org).map((repo) => repo.split("/")[1]!);
  return [{ type: "github_app_installation" as const, org, repositories, ...(permissions ? { permissions } : {}) }];
}
