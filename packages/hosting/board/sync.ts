import { createSlackAdapter } from "@chat-adapter/slack";
import { github, repos } from "@vercel/board/sync-github";
import { slack, channels } from "@vercel/board/sync-slack";
import type { SlackProvider } from "@vercel/board/sync-slack";
import { directGitHubConfig, directGitHubAdapter } from "./direct-github.ts";

export const createBoardSync = (options: {
  mode: "managed" | "self-hosted" | "preview";
  slackDelivery: "board" | "eve";
  connectors: { github: string; slack: string };
  repositories: (
    login: () => Promise<string | null>
  ) => Parameters<typeof repos>[0];
  githubLogin: () => Promise<string | null>;
  slackChannels: Record<string, string>;
  fixtureSlack: () => Record<string, SlackProvider>;
}) => {
  const boardSlack = options.slackDelivery === "board";
  if (options.mode === "preview") {
    return boardSlack ? options.fixtureSlack() : {};
  }
  if (options.mode === "managed") {
    return {
      github: github(
        options.connectors.github,
        repos(options.repositories(options.githubLogin))
      ),
      ...(boardSlack && {
        slack: slack(
          { adapter: options.connectors.slack, join: true },
          channels(options.slackChannels)
        ),
      }),
    };
  }
  const config = directGitHubConfig();
  const botToken = process.env.FACTORY_SLACK_BOT_TOKEN;
  const signingSecret = process.env.FACTORY_SLACK_SIGNING_SECRET;
  return {
    ...(config && {
      github: github(
        { adapter: directGitHubAdapter(config) },
        repos(
          options.repositories(
            async () => await Promise.resolve(`${config.slug}[bot]`)
          )
        )
      ),
    }),
    ...(boardSlack &&
      (botToken !== undefined &&
      botToken !== "" &&
      signingSecret !== undefined &&
      signingSecret !== ""
        ? {
            slack: slack(
              {
                adapter: createSlackAdapter({ botToken, signingSecret }),
                join: true,
              },
              channels(options.slackChannels)
            ),
          }
        : options.fixtureSlack())),
  };
};
