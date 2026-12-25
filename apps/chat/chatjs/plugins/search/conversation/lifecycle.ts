import { backfillEveSearchConversation } from "../search-backfill";
import { inArray } from "drizzle-orm";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { eveSearchText } from "../database/tables";

export default {
  async afterBranch({ ownerId, branchId, sessionId }) {
    await backfillEveSearchConversation(ownerId, branchId, sessionId);
  },
  onDeleteConversations: async (tx, { branchIds }) => {
    if (branchIds.length === 0) {
      return;
    }
    await tx
      .delete(eveSearchText)
      .where(inArray(eveSearchText.branchId, [...branchIds]));
  },
} satisfies ChatServerIntegration;
