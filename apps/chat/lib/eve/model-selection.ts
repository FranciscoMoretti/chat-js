import { agentConfig } from "@/lib/agent-config";
import type { ModelData } from "@/lib/ai/model-data";
import { loadModelCatalog } from "@/lib/ai/model-catalog";
import {
  buildWebChatModels,
  getDefaultWebChatModelId,
} from "@/lib/ai/web-chat-models";
import {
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
export { EveModelUnavailableError } from "./resolve-model";
export { loadDefaultEveWebModelId, loadEveModelDefinition, resolveEveModel };
