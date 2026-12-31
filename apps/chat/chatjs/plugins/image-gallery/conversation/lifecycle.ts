import { z } from "zod";
import { imageArtifactsSchema } from "@/chatjs/shared/artifacts/images";
import { saveImages } from "../queries";
import { inArray } from "drizzle-orm";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { imageGalleryEntry } from "../database/tables";

const receipt = z.strictObject({
  callId: z.string().min(1),
  images: imageArtifactsSchema,
});

export default {
  async onAccountActivity(scope, payload) {
    if (scope.isChild) {
      throw new Error("Gallery requires a root session.");
    }
    const { callId, images } = receipt.parse(payload);
    await saveImages(scope, callId, images);
  },
  async onDeleteConversations(tx, { branchIds }) {
    if (branchIds.length > 0) {
      await tx
        .delete(imageGalleryEntry)
        .where(inArray(imageGalleryEntry.branchId, [...branchIds]));
    }
  },
} satisfies ChatServerIntegration;
