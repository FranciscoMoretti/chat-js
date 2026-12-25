import { z } from "zod";
import { imageArtifactsSchema } from "@/chatjs/shared/artifacts/images";

const receipt = z.object({
  kind: z.literal("chatjs.tool-result"),
  status: z.literal("success"),
  version: z.literal(1),
  output: z.object({ imageArtifacts: imageArtifactsSchema }),
});

export const receiptImages = (output: unknown) => {
  const parsed = receipt.safeParse(output);
  return parsed.success ? parsed.data.output.imageArtifacts : [];
};
