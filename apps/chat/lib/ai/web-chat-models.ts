import { webModels } from "@/integrations/models";
import { agentConfig, agentModel } from "@/lib/agent-config";
import type { ModelData } from "./model-data";
import { languageModelChoices } from "./model-choices";
import type { LanguageModelChoice } from "./model-choices";

type AppModelDefinition = LanguageModelChoice;

const getConfiguredWebChatModel = (
  defaultModelId: string = agentModel
): string => webModels.model ?? defaultModelId;

const isWebChatModelAllowed = (modelId: string): boolean => {
  const { modelIds } = webModels;
  return (
    modelIds === undefined ||
    modelIds.length === 0 ||
    modelIds.includes(modelId)
  );
};

const buildWebChatModels = (
  models: readonly ModelData[]
): AppModelDefinition[] =>
  languageModelChoices(models, agentConfig).filter((model) =>
    isWebChatModelAllowed(model.id)
  );

const getDefaultWebChatModelId = (
  models: readonly Pick<AppModelDefinition, "apiModelId" | "id">[],
  preferredModelId = getConfiguredWebChatModel()
): string | undefined =>
  models.find((model) => model.id === preferredModelId)?.id ??
  models.find((model) => model.id === model.apiModelId)?.id ??
  models[0]?.id;

export {
  buildWebChatModels,
  getConfiguredWebChatModel,
  getDefaultWebChatModelId,
  isWebChatModelAllowed,
};
export type { AppModelDefinition };
