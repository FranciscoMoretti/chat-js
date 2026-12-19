import { createSlackSync } from "../../hosting/sync.ts";
import { channel, projectName } from "../project.ts";

/** Map Slack names or IDs to channel names in this Board workspace. */
const configuredChannels: Record<string, string> = {
  // "#web": "web",
};

export const slackMirror = {
  connector: `slack/${projectName()}`,
  channels: Object.fromEntries(
    Object.entries(configuredChannels).map(([source, target]) => [
      source,
      channel(target),
    ])
  ),
};

export const slackSync = (mode: "managed" | "preview" | "self-hosted") =>
  createSlackSync({
    mode,
    connector: slackMirror.connector,
    slackChannels: slackMirror.channels,
  });
