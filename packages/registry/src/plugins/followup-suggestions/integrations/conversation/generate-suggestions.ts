import { claimEveFollowup, finishEveFollowup } from "./followup-queries";
import { generateSuggestions } from "@/chatjs/plugins/followup-suggestions/suggestion-model";
import type { FollowupContext } from "./followup-context";
import { agentConfig } from "@/lib/agent-config";
import { createModuleLogger } from "@/lib/logger";
import { resolveMeteredModel } from "@/lib/eve/model-accounting";
import type { ModelCallScope } from "@/lib/eve/model-ledger";

const log = createModuleLogger("eve.followup-suggestions");

/** Optional generation is claimed once; failures never fail the completed answer. */
export const generateEveFollowupSuggestions = async (
  context: FollowupContext,
  scope: ModelCallScope & { readonly turnId: string; readonly eventId: string }
): Promise<void> => {
  if (
    !(agentConfig.tools.followupSuggestions.enabled && context.assistant.trim())
  ) {
    return undefined;
  }
  const modelId = agentConfig.tools.followupSuggestions.default;
  try {
    const chatId = await claimEveFollowup(
      scope.ownerId,
      scope.sessionId,
      scope.turnId,
      scope.eventId
    );
    if (chatId === null) {
      return;
    }
    const resolved = await resolveMeteredModel(modelId, scope);
    const suggestions = await generateSuggestions(resolved, context);
    await finishEveFollowup(scope.ownerId, chatId, scope.eventId, suggestions);
  } catch (error) {
    log.error(
      {
        eventId: scope.eventId,
        errorType: error instanceof Error ? error.name : "unknown",
        sessionId: scope.sessionId,
        turnId: scope.turnId,
      },
      "Follow-up generation or storage failed"
    );
  }
};
