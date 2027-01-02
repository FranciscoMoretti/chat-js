import type { LanguageModelV4 } from "@ai-sdk/provider";
import { directTextModel } from "@/integrations/providers/model-options";

import { modelPolicy } from "@/lib/model-policy";
import type { ModelData } from "@/lib/ai/model-data";
import { loadChatModels } from "@/lib/ai/chat-catalog";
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
  defaultEveWebModelId(await loadChatModels(), preferredModelId);

const loadEveModelDefinition = async (requestedId?: string) =>
  await loadModel(
    requestedId ?? defaultEveWebModelId,
    modelPolicy.disabledModels,
    loadChatModels
  );
const resolveEveModel = async (requestedId?: string) =>
  await resolveConfiguredModel(requestedId ?? defaultEveWebModelId);

/** Direct text generation keeps provider IDs and separates inline xAI reasoning from text. */
const resolveAuxiliaryModel = async (
  modelId: string
): Promise<LanguageModelV4> => {
  const model = await loadEveModelDefinition(modelId);
  return directTextModel(model, createGatewayLanguageModel(model.apiModelId));
};

export { EveModelUnavailableError } from "./resolve-model";
export {
  loadDefaultEveWebModelId,
  loadEveModelDefinition,
  resolveAuxiliaryModel,
  resolveEveModel,
};
