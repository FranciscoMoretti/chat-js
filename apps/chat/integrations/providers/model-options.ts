import { extractReasoningMiddleware, wrapLanguageModel } from "ai";
import type {
  LanguageModelV4,
  JSONObject,
  SharedV4ProviderOptions,
} from "@ai-sdk/provider";

const ANTHROPIC_REASONING_BUDGET_TOKENS = 4096;
const GOOGLE_REASONING_BUDGET_TOKENS = 10_000;

const getOpenAIProviderOptions = (
  apiModelId: string,
  reasoning: boolean
): JSONObject => {
  if (!reasoning) {
    return {};
  }
  // Vercel IDs include the provider prefix; direct OpenAI IDs do not.
  const modelName = apiModelId.split("/").pop() ?? apiModelId;
  const options: JSONObject = {
    reasoningSummary: "auto",
  };
  if (
    modelName === "gpt-5" ||
    modelName === "gpt-5-mini" ||
    modelName === "gpt-5-nano"
  ) {
    options.reasoningEffort = "low";
  }
  return options;
};

const getModelProviderOptions = (
  model: Readonly<{
    apiModelId: string;
    owned_by: string;
    reasoning: boolean;
  }>
): SharedV4ProviderOptions => {
  switch (model.owned_by) {
    case "openai": {
      return {
        openai: getOpenAIProviderOptions(model.apiModelId, model.reasoning),
      };
    }
    case "anthropic": {
      if (model.reasoning) {
        return {
          anthropic: {
            thinking: {
              budgetTokens: ANTHROPIC_REASONING_BUDGET_TOKENS,
              type: "enabled",
            },
          },
        };
      }
      return { anthropic: {} };
    }
    case "xai": {
      return { xai: {} };
    }
    case "google": {
      if (model.reasoning) {
        return {
          google: {
            thinkingConfig: {
              thinkingBudget: GOOGLE_REASONING_BUDGET_TOKENS,
            },
          },
        };
      }
      return { google: {} };
    }
    default: {
      return {};
    }
  }
};

export { getModelProviderOptions };

/** Direct text output keeps provider IDs. Session models use EVE's own
 * reasoning handling and carry the selected ID on accounting receipts. */
export const directTextModel = (
  selection: Readonly<{ owned_by: string; reasoning: boolean }>,
  model: LanguageModelV4
): LanguageModelV4 =>
  selection.reasoning && selection.owned_by === "xai"
    ? wrapLanguageModel({
        middleware: extractReasoningMiddleware({ tagName: "think" }),
        model,
      })
    : model;
