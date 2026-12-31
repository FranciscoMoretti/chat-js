import { z } from "zod";
import { indexEveSearchText } from "../search-queries";
import { backfillEveSearchConversation } from "../search-backfill";
import { inArray } from "drizzle-orm";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { eveSearchText } from "../database/tables";

const searchEntries = z
  .array(z.strictObject({ key: z.string().min(1), text: z.string().min(1) }))
  .max(256);

export default {
  async onAccountActivity({ ownerId, branchId, sessionId, isChild }, payload) {
    if (isChild) {
      throw new Error("Search requires a root session.");
    }
    if (payload === "backfill") {
      await backfillEveSearchConversation(ownerId, branchId, sessionId);
      return;
    }
    await indexEveSearchText(
      { ownerId, branchId, sessionId },
      searchEntries.parse(payload)
    );
  },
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
