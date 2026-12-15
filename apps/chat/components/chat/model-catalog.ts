"use client";

import { createContext, useContext } from "react";
import type { AppModelDefinition } from "@/lib/ai/app-models";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

/** Visibility only limits new selections. Retained and historical choices still resolve. */
export const createModelCatalog = (
  allModels: readonly ReadonlyNativeSurface<AppModelDefinition>[],
  enabled?: ReadonlySet<string>
) => {
  const byId = new Map(allModels.map((model) => [model.id, model]));
  return {
    allModels,
    models: enabled
      ? allModels.filter((model) => enabled.has(model.id))
      : allModels,
    getModelById: (id: string) => byId.get(id),
  };
};

type ModelCatalog = ReturnType<typeof createModelCatalog>;
export const ChatModelsContext = createContext<ModelCatalog | undefined>(
  undefined
);

export const useChatModels = (): ModelCatalog => {
  const context = useContext(ChatModelsContext);
  if (context === undefined) {
    throw new Error("useChatModels must be used within a ChatModelsProvider");
  }
  return context;
};
