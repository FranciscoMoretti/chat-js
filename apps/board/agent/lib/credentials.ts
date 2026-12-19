import { defineState } from "eve/context";

import type { ToolContext } from "eve/tools";
import { githubScope, threadRepos } from "../../lib/github";
import { productionEnvironment } from "../sandbox";
import { githubConnector, repoChannels } from "../../lib/board/channels.ts";
import { workerClient } from "../../lib/board/board-client.ts";
import { NAME } from "../../lib/board/identity.ts";
import { policy } from "./policy.ts";
import { serviceChannels, threadServices } from "../../lib/board/services.ts";
import { agentBoard } from "./vb-tool.ts";
import { stale } from "./tokens";

const GITHUB_MS = 30 * 60_000;
const BOARD_RETRY_MS = 10_000;
const GIT_EMAIL = `${NAME}@users.noreply.github.com`;

/** A thread's first message, or null when it couldn't be read. */
type Root =
  | Awaited<ReturnType<ReturnType<typeof agentBoard>["thread"]>>["message"]
  | null;

/**
 * A GitHub token for this thread's repos only (`threadRepos`), among the ones the board brings in:
 * code run from one repo's PR can't reach the others. Null without a repo.
 */
const githubToken = async (
  getToken: typeof import("@vercel/connect").getToken,
  thread: string,
  root: Root
) => {
  if (!root) {
    console.warn(
      `[factory] couldn't read thread ${thread}, so the agent can't reach GitHub this turn`
    );
    return null;
  }
  const repos = threadRepos(root, repoChannels);
  const scope = githubScope(repos);
  if (!scope) {
    console.warn(
      `[factory] no repo to scope a GitHub token to for thread ${thread} (repoChannels in channels.ts), so the agent can't reach GitHub this turn`
    );
    return null;
  }
  return await getToken(githubConnector, {
    subject: { type: "app" },
    validityBufferMs: GITHUB_MS,
    authorizationDetails: scope,
  }).catch(() => {
    console.warn(
      "[factory] GitHub token unavailable for the current thread. Check the connector and mapped repository permissions."
    );
    return null;
  });
};

const given = defineState("factory.credentials", () => ({ until: 0 }));

/** Puts fresh tokens and git's identity in the sandbox: always with `force` (each turn's start, which also covers a sandbox eve recreated), else when they're near their end. */
export const give = async (
  ctx: Pick<ToolContext, "getSandbox">,
  thread: string,
  { force = false } = {}
) => {
  if (productionEnvironment === undefined) {
    return;
  }
  const now = Date.now();
  if (!force && !stale(given.get().until, now)) {
    return;
  }
  const sandbox = await ctx.getSandbox(productionEnvironment);
  const { getToken } = await import("@vercel/connect");
  const read = await agentBoard(workerClient)
    .thread(thread)
    .then((view) => ({ root: view.message, failed: false }))
    .catch(() => ({ root: null, failed: true }));
  const { root } = read;
  const github = await githubToken(getToken, thread, root);
  // Other services' keys: only in the channels services.ts gives them.
  const services = threadServices(root?.channel, serviceChannels);
  await sandbox.setNetworkPolicy(policy({ github, services }));
  const git = await sandbox.run({
    command: `git config --global user.name ${JSON.stringify(NAME)} && git config --global user.email ${GIT_EMAIL}`,
  });
  if (git.exitCode !== 0) {
    throw new Error(`git config failed: ${git.stderr.slice(-300)}`);
  }
  // Without GitHub, the next turn's start asks again: the connector may be set up by then.
  const nextRefresh = github === null ? Infinity : now + GITHUB_MS;
  given.update(() => ({
    until: read.failed ? now + BOARD_RETRY_MS : nextRefresh,
  }));
};
