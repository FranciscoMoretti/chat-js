import type { TurnModelContribution } from "@/chatjs/core/chat/turn-model-picker";

export const resolveTurnModels = (
  contribution?: TurnModelContribution
): Required<TurnModelContribution> => ({
  TurnModelPicker: contribution?.TurnModelPicker ?? (() => null),
  selectedModelIds:
    contribution?.selectedModelIds ??
    ((selection) => (typeof selection === "string" ? [selection] : [])),
  editSelection: contribution?.editSelection ?? ((): undefined => undefined),
  PendingResponseCards: contribution?.PendingResponseCards ?? (() => null),
  operationModelSelection:
    contribution?.operationModelSelection ??
    ((operation) => ("modelId" in operation ? operation.modelId : undefined)),
});
