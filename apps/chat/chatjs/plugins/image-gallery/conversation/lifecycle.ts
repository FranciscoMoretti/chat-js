import { inArray } from "drizzle-orm";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { imageGalleryEntry } from "../database/tables";

export default {
  async onDeleteConversations(tx, { branchIds }) {
    if (branchIds.length > 0) {
      await tx
        .delete(imageGalleryEntry)
        .where(inArray(imageGalleryEntry.branchId, [...branchIds]));
    }
  },
} satisfies ChatServerIntegration;
