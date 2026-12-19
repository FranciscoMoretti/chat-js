import type {
  TurnModelPickerProps,
  SelectedModelValue,
} from "@/chatjs/core/chat/turn-model-picker";
import type { SelectedCreation } from "@/lib/conversations/creation-contract";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { LogicalChatSnapshot } from "@/lib/eve/logical-chat";

export const selectedModelIds = (selection: SelectedModelValue): string[] =>
  typeof selection === "string" ? [selection] : [];

export const TurnModelPicker = (_props: TurnModelPickerProps): null => null;

export const editSelection = (
  _snapshot: LogicalChatSnapshot,
  _logicalMessageId: string
): SelectedModelValue | undefined => undefined;
export const PendingResponseCards = (_props: {
  readonly operation: {
    readonly operationId: string;
    readonly modelIds: readonly string[];
  };
}): null => null;

export const operationModelSelection = (
  operation: ReadonlyNativeSurface<SelectedCreation>
) => ("modelId" in operation ? operation.modelId : undefined);
