export const projectChannelIds = ["slack", "teams", "whatsapp"] as const;

export type ProjectChannelId = (typeof projectChannelIds)[number];

const channelServices = {
  slack: { redis: false },
  teams: { redis: false },
  whatsapp: { redis: true },
} satisfies Record<ProjectChannelId, { redis: boolean }>;

export const channelNeedsRedis = (channels: readonly string[] = []) =>
  projectChannelIds.some(
    (id) => channels.includes(id) && channelServices[id].redis
  );

export const projectChannelCredentials = {
  slack: ["SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET"],
  teams: ["MICROSOFT_APP_ID", "MICROSOFT_APP_PASSWORD"],
  whatsapp: [
    "WHATSAPP_APP_SECRET",
    "WHATSAPP_ACCESS_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_VERIFY_TOKEN",
    "REDIS_URL",
  ],
} as const satisfies Record<ProjectChannelId, readonly string[]>;
