/** A single model ID or the requested response count per model. */
export type SelectedModelValue =
  | string
  | Readonly<Partial<Record<string, number>>>;

export interface TurnModelPickerProps {
  readonly value: SelectedModelValue;
  readonly onChange: (value: SelectedModelValue) => void | Promise<void>;
  readonly retainedModelId?: string;
  readonly retainedModelIds?: readonly string[];
  readonly fallbackModelName?: string;
  readonly disabled?: boolean;
}
