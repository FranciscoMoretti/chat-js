import type { ChannelView } from "@vercel/board";
import { z } from "zod";

export const channelChange = z.strictObject({
  path: z.string().min(1).max(512),
  position: z.enum(["normal", "pinned", "hidden"]),
  details: z
    .strictObject({
      name: z
        .string()
        .trim()
        .max(64)
        .regex(/^[^\r\n]*$/u),
      topic: z.string().trim().max(240),
    })
    .optional(),
});

export type ChannelChange = z.infer<typeof channelChange>;
export type WorkspaceChannel = ChannelView &
  ChannelChange & { canManage: boolean };

export const channelLabel = (
  path: string,
  details?: ChannelChange["details"]
) => {
  const name = details?.name ?? "";
  return name.length > 0 ? name : (path.split("/").at(-1) ?? path);
};
