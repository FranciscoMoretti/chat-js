import type { PresetConfig } from "shadcn/preset";
import type { FactoryOptions } from "../create-interfaces";
import type { UiBase } from "../../../../packages/registry/ui-bases";

export type FactoryPreviewOptions = Readonly<{
  scene: string;
  base: UiBase;
  direction: "ltr" | "rtl";
  iconLibrary: PresetConfig["iconLibrary"];
  plugins: FactoryOptions;
}>;

export interface FactoryPreviewSession {
  update: (options: FactoryPreviewOptions) => void;
  unmount: () => void;
}

export interface FactoryPreviewRuntime {
  mount: (
    container: HTMLElement,
    options: FactoryPreviewOptions
  ) => Promise<FactoryPreviewSession>;
}

declare global {
  interface Window {
    chatjsFactoryPreview?: FactoryPreviewRuntime;
  }
}
