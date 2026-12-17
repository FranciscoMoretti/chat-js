import { createSlackAdapter } from "@chat-adapter/slack";
import type { SlackProvider } from "@vercel/board/sync-slack";
import { slack, channels } from "@vercel/board/sync-slack";

export const createSlackSync = (options: {
  mode: "managed" | "self-hosted" | "preview";
  connector: string;
  slackChannels: Record<string, string>;
}): Record<string, SlackProvider> => {
  if (
    options.mode === "preview" ||
    !Object.keys(options.slackChannels).length
  ) {
    return {};
  }
  if (options.mode === "managed") {
    return {
      slack: slack(
        { adapter: options.connector, join: true },
        channels(options.slackChannels)
      ),
    };
  }
  const botToken = process.env.BOARD_SLACK_BOT_TOKEN;
  const signingSecret = process.env.BOARD_SLACK_SIGNING_SECRET;
  if (
    botToken === undefined ||
    botToken === "" ||
    signingSecret === undefined ||
    signingSecret === ""
  ) {
    return {};
  }
  return {
    slack: slack(
      { adapter: createSlackAdapter({ botToken, signingSecret }), join: true },
      channels(options.slackChannels)
    ),
  };
};
