import { createSlackAdapter } from "@chat-adapter/slack";
import { slack, channels } from "@vercel/board/sync-slack";
import type { SlackProvider } from "@vercel/board/sync-slack";

export const createSlackSync = (options: {
  mode: "managed" | "self-hosted" | "preview";
  slackDelivery: "board" | "eve";
  connector: string;
  slackChannels: Record<string, string>;
  fixtureSlack: () => Record<string, SlackProvider>;
}) => {
  if (options.slackDelivery === "eve") {
    return {};
  }
  if (options.mode === "preview") {
    return options.fixtureSlack();
  }
  if (options.mode === "managed") {
    return {
      slack: slack(
        { adapter: options.connector, join: true },
        channels(options.slackChannels)
      ),
    };
  }
  const botToken = process.env.FACTORY_SLACK_BOT_TOKEN;
  const signingSecret = process.env.FACTORY_SLACK_SIGNING_SECRET;
  if (
    botToken === undefined ||
    botToken === "" ||
    signingSecret === undefined ||
    signingSecret === ""
  ) {
    return options.fixtureSlack();
  }
  return {
    slack: slack(
      { adapter: createSlackAdapter({ botToken, signingSecret }), join: true },
      channels(options.slackChannels)
    ),
  };
};
