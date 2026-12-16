import { z } from "zod";
import { isFileStorageKey } from "@/lib/file-url";

const imageArtifactSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(160),
  source: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("svg"),
      markup: z
        .string()
        .max(1_048_576)
        .regex(/<svg[\s>]/u),
    }),
    z.object({
      kind: z.literal("file"),
      key: z.string().refine(isFileStorageKey),
      mediaType: z.enum([
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
        "image/avif",
      ]),
    }),
  ]),
});

type ImageArtifact = z.infer<typeof imageArtifactSchema>;

/** Completed images published by a tool. IDs are stable within the tool call. */
export const imageArtifactsSchema = z.array(imageArtifactSchema).max(32);
export type { ImageArtifact };
