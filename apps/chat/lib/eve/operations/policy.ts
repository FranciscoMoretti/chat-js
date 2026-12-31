import { isFileStorageConfigured } from "../../file-storage";
import { billing } from "@/integrations/billing";
import { z } from "zod";
import { systemPrompt } from "../../ai/prompts";
import { frontendToolsSchema } from "../../ai/types";
import {
  getConfiguredWebChatModel,
  isWebChatModelAllowed,
} from "../../ai/web-chat-models";
import { loadDefaultEveWebModelId } from "../model-selection";

const modelId = z.string().min(1).max(200);
const request = z.strictObject({
  requested: modelId.optional(),
  retained: modelId.optional(),
  selectedTool: frontendToolsSchema.nullable(),
});

// The app selects from its web catalog. Gateway availability, credentials,
// tool configuration and the agent's approval policy stay with the worker.
export const chatPolicy = async (input: unknown) => {
  const { requested, retained } = request.parse(input);
  if (requested !== undefined && !isWebChatModelAllowed(requested)) {
    throw new Error("This model is not enabled for web chat.");
  }
  const preferred = requested ?? retained;
  return {
    modelId:
      preferred !== undefined && isWebChatModelAllowed(preferred)
        ? preferred
        : await loadDefaultEveWebModelId(getConfiguredWebChatModel()),
    instructions: systemPrompt(),
    metered: billing.debit !== undefined,
    storageReady: isFileStorageConfigured(),
  };
};
