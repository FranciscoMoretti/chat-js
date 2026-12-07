import { z } from "zod";
import { agentReasoningLevels } from "./agent-configuration";
import { eveItemIdSchema } from "./eve-catalog";

export const boardBackends = ["managed", "postgres"] as const;

export const boardAgentSelectionSchema = z.strictObject({
  model: z
    .string()
    .trim()
    .max(200)
    .regex(/^[^\s\p{Cc}]+$/u)
    .optional(),
  reasoning: z.enum(agentReasoningLevels),
  capabilities: z
    .array(eveItemIdSchema)
    .max(200)
    .transform((items) => [...new Set(items)]),
});

export const boardAppSelectionSchema = z.strictObject({
  kind: z.literal("board"),
  backend: z.enum(boardBackends).default("managed"),
  agent: boardAgentSelectionSchema.optional(),
});

export const appSelectionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("chat") }),
  boardAppSelectionSchema,
]);

export type BoardAppSelection = z.infer<typeof boardAppSelectionSchema>;
