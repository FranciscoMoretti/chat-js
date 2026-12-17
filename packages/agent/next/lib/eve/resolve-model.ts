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
  disabledModels: readonly string[]
): Promise<EveModelDefinition> => {
  const models = await loadModelCatalog();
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
  const { agentConfig } = await import("../agent-config");
  const resolved = await resolveEveModel(selection, agentConfig.disabledModels);
  if (!contextWindow) {
    return resolved;
  }
  const override = contextWindow.override?.trim();
  const tokens =
    override !== undefined && override !== ""
      ? Number(override)
      : (resolved.modelContextWindowTokens ?? contextWindow.fallback);
  if (!Number.isSafeInteger(tokens) || tokens < 1) {
    throw new Error("Model context window must be a positive integer.");
  }
  return { ...resolved, modelContextWindowTokens: tokens };
};
