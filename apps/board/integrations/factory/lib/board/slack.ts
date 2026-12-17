import { application } from "../../../../app.config.ts";
import { createSlackSync } from "../../hosting/sync.ts";
import { fixtureSlack } from "../fixture-slack.ts";
import { channel, projectName, slackChannel } from "../project.ts";

export const slackConnector = `slack/${projectName()}`;

/** Each Slack channel (a name or an ID) and the board channel it mirrors, both ways. */
const configuredChannels: Record<string, string> = {
  [slackChannel("-rsi")]: channel("rsi"),
  ...(process.env.FACTORY_SLACK_CHANNEL ? { [process.env.FACTORY_SLACK_CHANNEL]: channel("sparka") } : {}),
  // "#web": channel("web"),
};

export const slackChannels = application.slackDelivery === "board" ? configuredChannels : {};

export const slackSync = (mode: "managed" | "preview" | "self-hosted") =>
  createSlackSync({
    mode,
    slackDelivery: application.slackDelivery,
    connector: slackConnector,
    slackChannels,
    fixtureSlack,
  });
