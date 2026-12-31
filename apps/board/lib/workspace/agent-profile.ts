import { z } from "zod";

export const agentProfileFields = z.strictObject({
  name: z.string().trim().min(1).max(80),
  instructions: z.string().trim().max(8000),
  model: z
    .string()
    .trim()
    .max(200)
    .regex(/^\S*$/u)
    .transform((value) => value || null)
    .nullable(),
  paused: z.boolean(),
  sharedWith: z.array(z.string().min(1).max(80)).max(200).default([]),
});
export const existingAgent = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().positive(),
});
export const agentChange = z.strictObject({
  ...agentProfileFields.shape,
  existing: existingAgent.optional(),
});
export type AgentChange = z.infer<typeof agentChange>;
export const agentModelChoices = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    provider: z.string(),
    reasoning: z.boolean(),
  })
);

export const savedAgent = z.object({
  id: z.uuid(),
  handle: z.string(),
  revision: z.number().int().positive(),
  ...agentProfileFields.shape,
});
export type SavedAgent = z.infer<typeof savedAgent>;
export const agentProfileHandle = (id: string) =>
  `agent-${BigInt(`0x${id.replaceAll("-", "")}`)
    .toString(36)
    .padStart(25, "0")}`;
export const isNamedAgent = (handle: string) =>
  /^agent-[a-z0-9]{25}$/u.test(handle);
