import { agentBoard } from "../../lib/board/agent-profile";
import { defineDynamic } from "eve";
import { verifyGitHubWriter } from "../../lib/board/github-access";
import { senderFrom } from "../../lib/board/trigger";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { repoChannels } from "../../lib/board/channels";
import { directGitHubConfig } from "../../hosting/direct-github";
import { directGitHubToken, threadRepos } from "../../lib/github";
import { selfHostedBoard } from "../../lib/local-board";
import { repoName } from "../../lib/onboard";
import { workerClient } from "../../lib/board/board-client";
import { authenticatedBoardThread } from "../lib/board/session";

const repo = z.string().transform((name, ctx) => {
  const parsed = repoName(name);
  if (parsed !== null) {
    return parsed;
  }
  ctx.addIssue({
    code: "custom",
    message: "Enter a GitHub repository such as owner/repo.",
  });
  return z.NEVER;
});
const number = z.number().int().positive();

const githubIssue = defineTool({
  description:
    "Read, open, or comment on a GitHub issue through the self-hosted Factory’s GitHub App. The current Board thread determines which repositories are available.",
  inputSchema: z.discriminatedUnion("action", [
    z.object({ action: z.literal("read"), repo, number }),
    z.object({
      action: z.literal("create"),
      repo,
      title: z.string().min(1).max(256),
      body: z.string().max(65_536).optional(),
    }),
    z.object({
      action: z.literal("comment"),
      repo,
      number,
      body: z.string().min(1).max(65_536),
    }),
  ]),
  async execute(input, ctx) {
    if (!selfHostedBoard) {
      return "Use the Factory’s GitHub CLI on Vercel.";
    }
    const config = directGitHubConfig();
    if (!config) {
      return "Configure the Factory GitHub App before using this tool.";
    }
    const thread = authenticatedBoardThread(ctx.session);
    if (thread === undefined) {
      return "A Board thread is required for GitHub access.";
    }
    const { message } = await agentBoard(workerClient).thread(thread);
    const target = threadRepos(message, repoChannels).find(
      (allowed) => allowed.toLowerCase() === input.repo.toLowerCase()
    );
    if (target === undefined) {
      return "That repository is outside this thread’s GitHub scope.";
    }
    const read = input.action === "read";
    const sender = senderFrom(ctx.session.auth.current?.attributes);
    if (sender && !(await verifyGitHubWriter(message, sender))) {
      return "Repository access is unavailable.";
    }
    const token = await directGitHubToken(
      config,
      target,
      read ? "read" : "write"
    );
    const issue = `https://api.github.com/repos/${target}/issues`;
    const url =
      input.action === "create"
        ? issue
        : `${issue}/${input.number}${input.action === "comment" ? "/comments" : ""}`;
    let body;
    if (input.action === "create") {
      body = { title: input.title, body: input.body };
    }
    if (input.action === "comment") {
      body = { body: input.body };
    }
    const response = await fetch(url, {
      method: read ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      return `GitHub did not complete the request (${response.status}).`;
    }
    const result = z
      .object({
        html_url: z.string().optional(),
        number: z.number().optional(),
        title: z.string().optional(),
        state: z.string().optional(),
        body: z.string().nullish(),
      })
      .parse(await response.json());
    return {
      url: result.html_url,
      number: result.number,
      title: result.title,
      state: result.state,
      ...(read && { body: result.body?.slice(0, 10_000) }),
    };
  },
});

export default defineDynamic((ctx) =>
  authenticatedBoardThread(ctx.session) === undefined ? null : githubIssue
);
