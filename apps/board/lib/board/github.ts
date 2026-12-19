import { createGitHubSync } from "../../hosting/direct-github.ts";
import { githubConnector, repoChannels } from "./channels.ts";
import { getToken } from "@vercel/connect";
import type { SyncFn } from "@vercel/board/sync";
import type { GitHubEvent, GitHubRepo } from "@vercel/board/sync-github";

import { z } from "zod";

const side = z
  .object({ repo: z.object({ full_name: z.string().optional() }).nullish() })
  .optional();
const pullRequest = z.object({
  user: z.object({ login: z.string().optional() }).nullish(),
  head: side,
  base: side,
});
type PR = z.infer<typeof pullRequest>;

/** A fork's branch, or a fork that's since gone. */
const fromFork = (pr: PR) =>
  (pr.base?.repo?.full_name ?? "") === "" ||
  pr.head?.repo?.full_name !== pr.base?.repo?.full_name;

/**
 * `repos()`'s map, but two kinds of PR start no thread. A fork's, because reviewing it runs its code
 * where the agent's GitHub token is. The factory's own, opened as `factory`'s login (its app's bot,
 * like `factory[bot]`), because the agent follows those itself, from the thread it built them for.
 * Comments, edits, and reactions only join threads that exist, so neither one's land either.
 */
export const withoutForksOrOwn = (
  map: Record<string, string>,
  factory: () => Promise<string | null>
): Record<string, GitHubRepo> =>
  Object.fromEntries(
    Object.entries(map).map(([repo, channel]) => [
      repo,
      intoUnless(channel, factory),
    ])
  );

/** Like `into()` from `@vercel/board/sync`, which imports everything. */
const intoUnless =
  (
    channel: string,
    factory: () => Promise<string | null>
  ): SyncFn<GitHubEvent> =>
  async (sync) => {
    if (sync.direction !== "in") {
      return;
    }
    const pr = z
      .object({ pull_request: pullRequest.nullish() })
      .nullish()
      .parse(sync.event.raw)?.pull_request;
    const starts =
      /^(?:pr|issue|review)\./u.test(sync.event.type) &&
      !(pr && (fromFork(pr) || pr.user?.login === (await factory())));
    await sync.import(starts ? channel : undefined);
  };

/** The login the connector's GitHub App acts as, looked up once. Null when the lookup fails, which leaves nothing out; the next call tries again. */
export const appLogin = (connector: string): (() => Promise<string | null>) => {
  let login: Promise<string | null> | undefined;
  return async () =>
    await (login ??= (async () => {
      const token = await getToken(connector, { subject: { type: "app" } });
      const response = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: "query { viewer { login } }" }),
      });
      const body = z
        .object({ data: z.object({ viewer: z.object({ login: z.string() }) }) })
        .parse(await response.json());
      return body.data.viewer.login;
    })().catch(() => {
      login = undefined;
      return null;
    }));
};

export const githubSync = (mode: "managed" | "preview" | "self-hosted") =>
  createGitHubSync({
    mode,
    connector: githubConnector,
    repositories: (login) => withoutForksOrOwn(repoChannels, login),
    githubLogin: appLogin(githubConnector),
  });
