import { z } from "zod";
import { workerApi } from "../worker-endpoint";

export const deletionPath = `${workerApi}/chat/deletion`;
export const sessionIdSchema = z.string().regex(/^[A-Za-z0-9_-]+$/u);
export const deletionCommand = z.discriminatedUnion("stage", [
  z.strictObject({ stage: z.literal("check") }),
  z.strictObject({
    stage: z.enum(["retire", "prepare", "purge"]),
    sessionId: sessionIdSchema,
  }),
]);
export const deletionReceipt = z.strictObject({
  command: deletionCommand,
  resources: z
    .strictObject({
      runIds: z.array(z.string().min(1)),
      streamIds: z.array(z.string().min(1)),
    })
    .optional(),
});
export type DeletionCommand = z.infer<typeof deletionCommand>;
