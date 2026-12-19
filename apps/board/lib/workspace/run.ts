import { z } from "zod";

// No credentials, native EVE session IDs or event payloads cross the browser boundary.
export const boardRun = z.object({
  sequence: z.number().int().positive(),
  post: z.string(),
  status: z.enum(["starting", "running", "completed", "failed", "cancelled"]),
  control: z.enum(["retry", "cancel"]).nullable(),
});

export const runCommand = z.strictObject({
  sequence: boardRun.shape.sequence,
  action: z.enum(["retry", "cancel"]),
});

export type RunCommand = z.infer<typeof runCommand>;
