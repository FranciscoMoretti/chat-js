import { z } from "zod";
import { agentReasoningLevels } from "./agent-configuration";
import { eveItemIdSchema } from "./eve-catalog";

export const boardBackends = ["managed", "postgres"] as const;
export const boardHostingOptions = ["vercel", "self-hosted"] as const;
export type BoardHosting = (typeof boardHostingOptions)[number];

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

export const boardAppSelectionSchema = z
  .strictObject({
    kind: z.literal("board"),
    backend: z.enum(boardBackends).default("managed"),
    agent: boardAgentSelectionSchema.optional(),
    hosting: z.enum(boardHostingOptions).optional(),
  })
  .refine(
    ({ hosting, backend }) =>
      hosting !== "self-hosted" || backend === "postgres",
    {
      path: ["backend"],
      message: "Select Postgres for self-hosted Factory.",
    }
  );

export const appSelectionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("chat") }),
  boardAppSelectionSchema,
]);

export type BoardAppSelection = z.infer<typeof boardAppSelectionSchema>;
