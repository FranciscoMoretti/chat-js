export const channelNameLimit = 90;
export const channelNamePattern = String.raw`[a-z0-9][a-z0-9_\-]*(?:/[a-z0-9][a-z0-9_\-]*)*`;
export const validChannel = new RegExp(`^${channelNamePattern}$`, "u");
