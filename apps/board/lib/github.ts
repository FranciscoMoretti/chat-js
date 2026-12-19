import { sign } from "node:crypto";
import type { directGitHubConfig } from "../hosting/direct-github.ts";

/** Channel mappings bound repository access. Only the SDK sets a root's origin. */
export const threadRepos = (
  root: {
    channel: string;
    deleted?: boolean;
    origin?: { thread?: string | null } | null;
  } | null,
  channels: Readonly<Record<string, string>>
): string[] => {
  if (!root || root.deleted === true || root.channel === "") {
    return [];
  }
  const mapped = Object.keys(channels).filter(
    (repo) => channels[repo] === root.channel
  );
  if (!root.origin || root.origin.thread?.startsWith("slack:") === true) {
    return mapped;
  }
  // A GitHub import can reach only its original repository in this channel.
  // Unknown and malformed external origins grant no access.
  const source = root.origin.thread
    ?.match(/^github:(?<repo>[^/:]+\/[^/:]+):\d+(?::|$)/iu)
    ?.groups?.repo?.toLowerCase();
  return mapped.filter((repo) => repo.toLowerCase() === source);
};

/**
 * What Connect needs to mint a GitHub token for `repos` alone, and with `permissions` (like
 * `contents:write`), only those. A token covers one org: the first repo's.
 */
export const githubScope = (repos: string[], permissions?: string[]) => {
  const org = repos[0]?.split("/")[0];
  if (!org) {
    return null;
  }
  const repositories = repos
    .filter((repo) => repo.split("/")[0] === org)
    .map((repo) => repo.split("/")[1]);
  return [
    {
      type: "github_app_installation" as const,
      org,
      repositories,
      ...(permissions ? { permissions } : {}),
    },
  ];
};

const encoded = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** Request a short-lived token for a single already-authorized repository. */
export const directGitHubToken = async (
  config: NonNullable<ReturnType<typeof directGitHubConfig>>,
  repo: string,
  permission: "read" | "write",
  request: typeof fetch = fetch
) => {
  const { appId, installationId, privateKey } = config;
  const now = Math.floor(Date.now() / 1000);
  const claims = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded({ iss: appId, iat: now - 60, exp: now + 540 })}`;
  const jwt = `${claims}.${sign("RSA-SHA256", Buffer.from(claims), privateKey).toString("base64url")}`;
  const response = await request(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${jwt}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        repositories: [repo.split("/")[1]],
        permissions: { issues: permission },
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );
  const body: unknown = await response.json().catch(() => null);
  if (
    !response.ok ||
    typeof body !== "object" ||
    body === null ||
    !("token" in body) ||
    typeof body.token !== "string" ||
    body.token === ""
  ) {
    throw new Error(
      `GitHub installation token request failed (${response.status}).`
    );
  }
  return body.token;
};
