import type { LanguageModelV4 } from "@ai-sdk/provider";
import { extractReasoningMiddleware, wrapLanguageModel } from "ai";
import type { AppModelId } from "@/lib/ai/app-model-id";

import { agentConfig } from "@/lib/agent-config";
import type { ModelData } from "@/lib/ai/model-data";
import { loadModelCatalog } from "@/lib/ai/model-catalog";
import {
  buildWebChatModels,
  getDefaultWebChatModelId,
} from "@/lib/ai/web-chat-models";
import {
  createGatewayLanguageModel,
  EveModelUnavailableError,
  loadEveModelDefinition as loadModel,
  resolveConfiguredModel,
} from "./resolve-model";

const defaultEveWebModelId = (
  models: readonly ModelData[],
  preferredModelId?: string
): string => {
  const id = getDefaultWebChatModelId(
    buildWebChatModels(models),
    preferredModelId
  );
  if (id === undefined) {
    throw new EveModelUnavailableError("No models are available for chat.");
  }
  return id;
};

const loadDefaultEveWebModelId = async (
  preferredModelId: string
): Promise<string> =>
  defaultEveWebModelId(await loadModelCatalog(), preferredModelId);

const loadEveModelDefinition = async (requestedId?: string) =>
  await loadModel(
    requestedId ?? defaultEveWebModelId,
    agentConfig.disabledModels
  );
const resolveEveModel = async (requestedId?: string) =>
  await resolveConfiguredModel(requestedId ?? defaultEveWebModelId);

/** Direct text generation keeps provider IDs and separates inline xAI reasoning from text. */
const resolveAuxiliaryModel = async (
  modelId: AppModelId
): Promise<LanguageModelV4> => {
  const model = await loadEveModelDefinition(modelId);
  const languageProvider = createGatewayLanguageModel(model.apiModelId);

  if (!model.reasoning || model.owned_by !== "xai") {
    return languageProvider;
  }

  return wrapLanguageModel({
    middleware: extractReasoningMiddleware({ tagName: "think" }),
    model: languageProvider,
  });
};

export { EveModelUnavailableError } from "./resolve-model";
export {
  loadDefaultEveWebModelId,
  loadEveModelDefinition,
  resolveAuxiliaryModel,
  resolveEveModel,
};
