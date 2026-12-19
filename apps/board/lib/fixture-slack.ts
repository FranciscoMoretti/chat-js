import { createSlackAdapter } from "@chat-adapter/slack";
import { channels, slack } from "@vercel/board/sync-slack";
import type { SlackProvider } from "@vercel/board/sync-slack";
import { isLocalBoardServer } from "./local-board.ts";
import { channel } from "./project.ts";

export const fixtureSlackChannel = "CFACTORYV3";

export const fixtureSlack = (): Record<string, SlackProvider> => {
  const api = process.env.FACTORY_FIXTURE_SLACK_API;
  const signingSecret = process.env.FACTORY_FIXTURE_SLACK_SECRET;
  if (
    !isLocalBoardServer() ||
    api === undefined ||
    api === "" ||
    signingSecret === undefined ||
    signingSecret === ""
  ) {
    return {};
  }
  const url = new URL(api);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") {
    throw new Error("The fixture Slack API must be on loopback.");
  }
  return {
    slack: slack(
      {
        adapter: createSlackAdapter({
          apiUrl: api,
          botToken: "factory-local-slack-fixture",
          signingSecret,
        }),
      },
      channels({ [fixtureSlackChannel]: channel("sparka") })
    ),
  };
};
