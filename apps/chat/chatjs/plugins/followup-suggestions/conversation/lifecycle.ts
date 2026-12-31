import { z } from "zod";
import { accountTurn } from "@/lib/eve/model-accounting";
import { followupEventId } from "../followup-completion";
import { generateEveFollowupSuggestions } from "../generate-suggestions";
import { inArray } from "drizzle-orm";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { eveFollowup } from "../database/tables";

const completed = z.strictObject({
  turnId: z.string().min(1),
  context: z.strictObject({
    user: z.string().max(12_000),
    assistant: z.string().max(12_000),
  }),
});

export default {
  async onAccountActivity(scope, payload) {
    const { turnId, context } = completed.parse(payload);
    const turn = accountTurn(scope, turnId);
    if (turn) {
      await generateEveFollowupSuggestions(context, {
        ...turn,
        eventId: followupEventId(scope.sessionId, turnId),
      });
    }
  },
  onDeleteConversations: async (tx, { sessionIds }) => {
    if (sessionIds.length > 0) {
      await tx
        .delete(eveFollowup)
        .where(inArray(eveFollowup.sessionId, [...sessionIds]));
    }
  },
} satisfies ChatServerIntegration;
