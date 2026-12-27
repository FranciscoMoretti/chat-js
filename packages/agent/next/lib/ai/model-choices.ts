import type { ModelData } from "./model-data";

export type LanguageModelChoice = ModelData & { readonly apiModelId: string };

interface ModelChoicePolicy {
  readonly disabledModels: readonly string[];
  readonly curatedDefaults: readonly string[];
  readonly providerOrder: readonly string[];
}

// Both web applications use the gateway ID for inference and a distinct
// selection ID for reasoning. Application-specific eligibility stays with each app.
export const languageModelChoices = (
  models: readonly ModelData[],
  policy: ModelChoicePolicy
): LanguageModelChoice[] => {
  const recommended = new Set(policy.curatedDefaults);
  const disabled = new Set(policy.disabledModels);
  const providerRank = (provider: string) => {
    const index = policy.providerOrder.indexOf(provider);
    return index === -1 ? policy.providerOrder.length : index;
  };
  return models
    .flatMap((model): LanguageModelChoice[] => {
      if (
        model.type !== "language" ||
        !model.output.text ||
        disabled.has(model.id)
      ) {
        return [];
      }
      const standard = { ...model, apiModelId: model.id, reasoning: false };
      return model.reasoning
        ? [
            { ...model, apiModelId: model.id, id: `${model.id}-reasoning` },
            standard,
          ]
        : [standard];
    })
    .toSorted(
      (left, right) =>
        Number(recommended.has(right.apiModelId)) -
          Number(recommended.has(left.apiModelId)) ||
        providerRank(left.owned_by) - providerRank(right.owned_by)
    );
};
