import type { AiInput, AiToolsInput } from "./ai-config";

export interface ConfigInput {
  ai?: AiInput;
}

type InstalledToolOverrides<Input> = Input extends {
  readonly ai: { readonly tools: infer Tools };
}
  ? {
      readonly ai: {
        readonly tools: Record<
          Exclude<keyof Tools, keyof NonNullable<AiToolsInput>>,
          never
        >;
      };
    }
  : unknown;

export const defineConfig = <const InputConfig extends ConfigInput>(
  config: InputConfig & InstalledToolOverrides<InputConfig>
): InputConfig => config;
