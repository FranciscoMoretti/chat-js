import { defineTool } from "eve/tools";
import { z } from "zod";
import { repoChannels } from "../../lib/board/channels";
import {
  directGitHubConfig,
  directGitHubToken,
} from "../../hosting/direct-github";
import { threadRepos } from "../../lib/github";
import { selfHostedBoard } from "../../lib/local-board";
import { repoName } from "../../lib/onboard";
import { factoryClient } from "../../lib/board/board-client";
import { threadOf } from "../lib/board";
import { agentBoard } from "../lib/vb-tool";

const repo = z.string().transform((name, ctx) => {
  const parsed = repoName(name);
  if (parsed !== null && parsed !== "") {
    return parsed;
  }
  ctx.addIssue({
    code: "custom",
    message: "Enter a GitHub repository such as owner/repo.",
  });
  return z.NEVER;
});
const number = z.number().int().positive();

export default defineTool({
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
    const thread = threadOf(ctx.session);
    if (thread === null || thread === "") {
      return "A Board thread is required for GitHub access.";
    }
    const { message } = await agentBoard(factoryClient).thread(thread);
    const target = threadRepos(message, Object.keys(repoChannels)).find(
      (allowed) => allowed.toLowerCase() === input.repo.toLowerCase()
    );
    if (target === undefined || target === "") {
      return "That repository is outside this thread’s GitHub scope.";
    }
    const read = input.action === "read";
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
    } else if (input.action === "comment") {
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
