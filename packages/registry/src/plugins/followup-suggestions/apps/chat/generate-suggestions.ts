import { claimEveFollowup, finishEveFollowup } from "./followup-queries";
import { generateSuggestions } from "@/chatjs/plugins/followup-suggestions/suggestion-model";
import { suggestForTurn } from "./suggest-for-turn";
import type { FollowupContext } from "./followup-context";
import { agentConfig } from "@/lib/agent-config";
import { createModuleLogger } from "@/lib/logger";
import type { accountTurn } from "@/lib/eve/model-accounting";

const log = createModuleLogger("eve.followup-suggestions");

/** Optional generation is claimed once; failures never fail the completed answer. */
export const generateEveFollowupSuggestions = async (
  context: FollowupContext,
  scope: NonNullable<ReturnType<typeof accountTurn>> & {
    readonly eventId: string;
  }
): Promise<void> => {
  const settings = agentConfig.tools.followupSuggestions;
  try {
    await suggestForTurn(context, {
      enabled: settings.enabled,
      claim: async () => {
        const chatId = await claimEveFollowup(
          scope.ownerId,
          scope.sessionId,
          scope.turnId,
          scope.eventId
        );
        if (chatId === null) {
          return null;
        }
        return {
          generate: async (exchange) =>
            await generateSuggestions(
              await scope.resolveModel(settings.default),
              exchange
            ),
          save: async (suggestions) => {
            await finishEveFollowup(
              scope.ownerId,
              chatId,
              scope.eventId,
              suggestions
            );
          },
        };
      },
    });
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
