import { z } from "zod";

const MAX_COPY_BYTES = 8_388_608;
const MAX_COPY_MESSAGES = 10_000;
const MAX_MODEL_ID_LENGTH = 512;
const MIN_LENGTH = 1;

const text = z.strictObject({
  type: z.literal("text"),
  text: z.string().min(MIN_LENGTH),
});
const file = z.strictObject({
  type: z.literal("file"),
  data: z.url({ protocol: /^(?:https?|data)$/u }),
  mediaType: z.string().min(MIN_LENGTH),
  filename: z.string().optional(),
});
const toolFields = {
  type: z.literal("tool"),
  name: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/u),
  input: z.record(z.string(), z.json()),
};
const tool = z.union([
  z.strictObject({ ...toolFields, output: z.json() }),
  z.strictObject({ ...toolFields, error: z.string().min(MIN_LENGTH) }),
]);

/** Trusted app metadata and EVE history parts captured before dispatch. */
const eveCopySeedSchema = z.strictObject({
  messages: z
    .array(
      z.discriminatedUnion("role", [
        z.strictObject({
          role: z.literal("user"),
          metadata: z.record(z.string(), z.json()).optional(),
          parts: z.array(z.union([text, file])),
        }),
        z.strictObject({
          role: z.literal("assistant"),
          modelId: z
            .string()
            .min(MIN_LENGTH)
            .max(MAX_MODEL_ID_LENGTH)
            .optional(),
          parts: z.array(z.union([text, tool])),
        }),
      ])
    )
    .max(MAX_COPY_MESSAGES),
});
export type EveCopySeed = z.infer<typeof eveCopySeedSchema>;

/** Validate and detach the bounded branch capture before accepting it. */
export const parseEveCopySeed = (value: unknown): EveCopySeed => {
  const encoded = JSON.stringify(value);
  if (
    encoded === undefined ||
    new TextEncoder().encode(encoded).byteLength > MAX_COPY_BYTES
  ) {
    throw new Error("Copy transcript byte limit exceeded.");
  }
  return eveCopySeedSchema.parse(value);
};
