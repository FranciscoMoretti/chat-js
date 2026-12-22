import type { ResponseSnapshot } from "./contracts";
import type { SelectedCreation } from "@/lib/conversations/creation-contract";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { ComponentType, FunctionComponent } from "react";

/** A single model ID or the requested response count per model. */
export type SelectedModelValue =
  | string
  | Readonly<Partial<Record<string, number>>>;

export type SignedOutScreenComponent = ComponentType<{
  readonly Picker: ComponentType<TurnModelPickerProps>;
}>;

export interface TurnModelPickerProps {
  readonly value: SelectedModelValue;
  readonly onChange: (value: SelectedModelValue) => void | Promise<void>;
  readonly retainedModelId?: string;
  readonly retainedModelIds?: readonly string[];
  readonly fallbackModelName?: string;
  readonly disabled?: boolean;
}

/** Chat supplies single-model behavior for any omitted operation. */
export interface TurnModelContribution {
  readonly TurnModelPicker: FunctionComponent<TurnModelPickerProps>;
  readonly selectedModelIds?: (selection: SelectedModelValue) => string[];
  readonly editSelection?: (
    snapshot: ResponseSnapshot,
    logicalMessageId: string
  ) => SelectedModelValue | undefined;
  readonly operationModelSelection?: (
    operation: ReadonlyNativeSurface<SelectedCreation>
  ) => SelectedModelValue | undefined;
  readonly PendingResponseCards?: ComponentType<{
    readonly operation: {
      readonly operationId: string;
      readonly modelIds: readonly string[];
    };
  }>;
}
