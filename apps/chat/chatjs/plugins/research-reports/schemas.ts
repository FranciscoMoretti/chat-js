import { isFileStorageKey } from "@/lib/file-url";
import { z } from "zod";

// Transcripts can outlive the worker and its sandbox.
export const researchInput = z.object({ request: z.string().min(1) });
export const researchOutput = z.discriminatedUnion("format", [
  z.object({ format: z.literal("progress") }),
  z.object({ format: z.literal("clarifying_questions"), answer: z.string() }),
  z.object({
    format: z.literal("report"),
    title: z.string(),
    publishedFile: z
      .object({ fileId: z.string().refine(isFileStorageKey) })
      .optional()
      .catch(undefined),
    callId: z.string().min(1).optional(),
  }),
]);
