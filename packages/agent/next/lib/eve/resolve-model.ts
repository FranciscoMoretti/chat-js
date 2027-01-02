import { modelPolicy } from "../model-policy";
import type { SessionModel } from "@/chatjs/core/session/contracts";
import { getModelProviderOptions } from "@/integrations/providers/model-options";
import { wrapLanguageModel } from "ai";
import { z } from "zod";
import { safeProviderErrors } from "./provider-errors";

import { getActiveGateway } from "@/lib/ai/active-gateway";
import type { ModelData } from "@/lib/ai/model-data";
import { loadModelCatalog } from "@/lib/ai/model-catalog";

const serializedOptions = z.record(z.string(), z.record(z.string(), z.json()));
type EveModelDefinition = ModelData & {
  apiModelId: string;
  selectedModelId: string;
};

class EveModelUnavailableError extends Error {
  public constructor(message?: string, options?: Readonly<ErrorOptions>) {
    super(message, options);
    this.name = "EveModelUnavailableError";
  }
}

const getEveModelDefinition = (
  id: string,
  models: readonly ModelData[],
  disabledModels: readonly string[]
): EveModelDefinition => {
  const model = models.find(
    (item: Readonly<ModelData>) =>
      item.id === id || (item.reasoning && `${item.id}-reasoning` === id)
  );
  if (
    !model ||
    model.type !== "language" ||
    !model.output.text ||
    disabledModels.includes(model.id)
  ) {
    throw new EveModelUnavailableError(
      "This model is not available for text generation."
    );
  }
  return {
    ...model,
    // The active gateway catalog above validates this ID at the runtime boundary.
    apiModelId: model.id,
    reasoning: model.reasoning && id.endsWith("-reasoning"),
    selectedModelId: id,
  };
};

type ModelSelection = string | ((models: readonly ModelData[]) => string);
const loadEveModelDefinition = async (
  requestedId: ModelSelection,
  disabledModels: readonly string[],
  loadCatalog = loadModelCatalog
): Promise<EveModelDefinition> => {
  const models = await loadCatalog();
  return getEveModelDefinition(
    typeof requestedId === "string" ? requestedId : requestedId(models),
    models,
    disabledModels
  );
};

/** Session receipts use the logical selection. Direct generation uses the provider ID. */
export const createGatewayLanguageModel = (
  apiModelId: string,
  selectedModelId?: string
) => {
  const model = getActiveGateway().createLanguageModel(apiModelId);
  if (selectedModelId === undefined) {
    return model;
  }
  return wrapLanguageModel({
    middleware: safeProviderErrors,
    model,
    modelId: selectedModelId,
  });
};

const resolveEveModel = async (
  requestedId: ModelSelection,
  disabledModels: readonly string[]
): Promise<SessionModel> => {
  const model = await loadEveModelDefinition(requestedId, disabledModels);
  return {
    model: createGatewayLanguageModel(model.apiModelId, model.selectedModelId),
    modelContextWindowTokens:
      model.context_window > 0 ? model.context_window : undefined,
    modelOptions: {
      providerOptions: serializedOptions.parse(getModelProviderOptions(model)),
    },
  };
};
export { EveModelUnavailableError, loadEveModelDefinition, resolveEveModel };

/** Resolve a hosted agent's model through its configured gateway and allowlist. */
export const resolveConfiguredModel = async (
  selection: ModelSelection,
  contextWindow?: { override?: string; fallback: number }
): Promise<SessionModel> => {
  const resolved = await resolveEveModel(selection, modelPolicy.disabledModels);
  const override = (
    contextWindow?.override ?? process.env.AGENT_MODEL_CONTEXT_WINDOW_TOKENS
  )?.trim();
  if (!contextWindow && (override === undefined || override === "")) {
    return resolved;
  }
  const tokens =
    override !== undefined && override !== ""
      ? Number(override)
      : (resolved.modelContextWindowTokens ?? contextWindow?.fallback);
  if (tokens === undefined || !Number.isSafeInteger(tokens) || tokens < 1) {
    throw new Error("Model context window must be a positive integer.");
  }
  return { ...resolved, modelContextWindowTokens: tokens };
};
