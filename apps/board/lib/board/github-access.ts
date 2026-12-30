import { getToken } from "@vercel/connect";
import { z } from "zod";
import { directGitHubConfig } from "../../hosting/direct-github.ts";
import { directGitHubToken, githubScope, threadRepos } from "../github.ts";
import { selfHostedBoard } from "../local-board.ts";
import { githubConnector, repoChannels } from "./channels.ts";
import type { GitHubSender } from "./trigger.ts";

const access = z.object({
  permission: z.enum(["write", "maintain", "admin"]),
  user: z.object({ id: z.number().int().positive() }),
});

export const githubWriter = async (
  repo: string,
  sender: GitHubSender,
  token: string,
  request: (
    input: string,
    init: RequestInit
  ) => Response | Promise<Response> = fetch
) => {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(repo)) {
    return false;
  }
  try {
    const response = await request(
      `https://api.github.com/repos/${repo}/collaborators/${encodeURIComponent(sender.login)}/permission`,
      {
        headers: { authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!response.ok) {
      return false;
    }
    const result = access.safeParse(await response.json());
    return result.success && result.data.user.id === sender.id;
  } catch {
    return false;
  }
};

// Only the repository selected by the original imported thread is eligible.
export const verifyGitHubWriter = async (
  root: Parameters<typeof threadRepos>[0],
  sender: GitHubSender
) => {
  if (root?.origin?.thread?.startsWith("github:") !== true) {
    return false;
  }
  const [repo] = threadRepos(root, repoChannels);
  if (!repo) {
    return false;
  }
  try {
    const scope = githubScope([repo], ["metadata:read"]);
    if (!scope) {
      return false;
    }
    const config = directGitHubConfig();
    const token = selfHostedBoard
      ? config && (await directGitHubToken(config, repo, "read"))
      : await getToken(githubConnector, {
          subject: { type: "app" },
          authorizationDetails: scope,
        });
    return (
      token !== null &&
      token !== "" &&
      (await githubWriter(repo, sender, token))
    );
  } catch {
    return false;
  }
};
