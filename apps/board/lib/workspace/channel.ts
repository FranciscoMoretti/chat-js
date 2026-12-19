import type { ChannelView } from "@vercel/board";
import { z } from "zod";

const position = z.enum(["normal", "pinned", "hidden"]);
const channelDetails = z.strictObject({
  name: z
    .string()
    .trim()
    .max(64)
    .regex(/^[^\r\n]*$/u),
  topic: z.string().trim().max(240),
});

export const channelChange = z
  .strictObject({
    path: z.string().min(1).max(512),
    position: position.optional(),
    details: channelDetails
      .partial()
      .refine(
        (fields) => fields.name !== undefined || fields.topic !== undefined
      )
      .optional(),
  })
  .refine(
    (input) => input.position !== undefined || input.details !== undefined
  );

export type ChannelChange = z.infer<typeof channelChange>;
export type WorkspaceChannel = ChannelView & {
  canManage: boolean;
  position: z.infer<typeof position>;
  details?: z.infer<typeof channelDetails>;
};

export const channelLabel = (
  path: string,
  details?: WorkspaceChannel["details"]
) => {
  const name = details?.name ?? "";
  return name.length > 0 ? name : (path.split("/").at(-1) ?? path);
};
