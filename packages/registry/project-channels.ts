export const projectChannelIds = ["slack", "teams", "whatsapp"] as const;

export type ProjectChannelId = (typeof projectChannelIds)[number];
