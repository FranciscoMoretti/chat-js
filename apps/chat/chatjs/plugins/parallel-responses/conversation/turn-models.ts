import type { TurnModelContribution } from "@/chatjs/core/chat/turn-model-picker";
import { modelCounts, selectedModelIds } from "../selected-model-ids";
import { logicalResponseSlots } from "../logical-response-slots";

import { ParallelResponseModelPicker as TurnModelPicker } from "../parallel-response-picker";
import { EveOptimisticResponseGroup as PendingResponseCards } from "../eve-optimistic-response-group";

export default {
  TurnModelPicker,
  PendingResponseCards,
  selectedModelIds,
  operationModelSelection: (operation) =>
    "modelIds" in operation
      ? modelCounts(operation.modelIds)
      : operation.modelId,
  editSelection: (snapshot, logicalMessageId) => {
    const group = logicalResponseSlots(snapshot, logicalMessageId);
    const modelIds = group?.slots.map((slot) => slot.modelId);
    return modelIds !== undefined && modelIds.every((id) => id !== null)
      ? modelCounts(modelIds)
      : undefined;
  },
} satisfies TurnModelContribution;
