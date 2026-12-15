"use client";
import { createContext, useContext } from "react";

interface DefaultModelContextType {
  readonly changeModel: (modelId: string) => void | Promise<void>;
  readonly defaultModel: string;
}

export const DefaultModelContext = createContext<
  DefaultModelContextType | undefined
>(undefined);

const useModelPreference = (): DefaultModelContextType => {
  const preference = useContext(DefaultModelContext);
  if (preference === undefined) {
    throw new Error("A model preference is required to select a model.");
  }
  return preference;
};

export const useDefaultModel = (): string => useModelPreference().defaultModel;
export const useModelChange = (): DefaultModelContextType["changeModel"] =>
  useModelPreference().changeModel;
