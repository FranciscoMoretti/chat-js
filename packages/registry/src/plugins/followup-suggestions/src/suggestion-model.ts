import { Output, generateText } from "ai";
import { modelRoles } from "@/lib/ai/gateways/models";
import type { SessionModel } from "@/chatjs/core/session/contracts";
import { eveFollowupSuggestions } from "./suggestion-output";

export const suggestionModel = modelRoles.light;

const FOLLOWUP_TIMEOUT_MS = 15_000;

export const generateSuggestions = async (
  resolved: SessionModel,
  context: { readonly user: string; readonly assistant: string }
) => {
  const result = await generateText({
    model: resolved.model,
    ...resolved.modelOptions,
    abortSignal: AbortSignal.timeout(FOLLOWUP_TIMEOUT_MS),
    maxOutputTokens: 512,
    // Hidden provider retries would lose per-attempt usage evidence.
    maxRetries: 0,
    messages: [
      { content: context.user, role: "user" },
      { content: context.assistant, role: "assistant" },
      {
        content:
          "What question should I ask next? Return 3 to 5 distinct suggested questions, each at most 80 characters. Use the conversation's language.",
        role: "user",
      },
    ],
    output: Output.object({ schema: eveFollowupSuggestions }),
  });
  return [...new Set(eveFollowupSuggestions.parse(result.output).suggestions)];
};
