"use client";

import React, { useMemo } from "react";
import type { AppModelDefinition } from "@/lib/ai/app-models";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";
import { useModelVisibility } from "@/integrations/chat/model-visibility";

import {
  ChatModelsContext,
  createModelCatalog,
} from "@/components/chat/model-catalog";

export const ChatModelsProvider = ({
  children,
  models,
}: {
  readonly children: ReadonlyReactNode;
  readonly models: readonly ReadonlyNativeSurface<AppModelDefinition>[];
}): React.JSX.Element => {
  const defaultEnabledIds = useMemo(
    () => new Set(models.map((model) => model.id)),
    [models]
  );
  const enabledModelsSet = useModelVisibility(defaultEnabledIds);

  const contextValue = useMemo(
    () => createModelCatalog(models, enabledModelsSet),
    [models, enabledModelsSet]
  );

  return (
    <ChatModelsContext.Provider value={contextValue}>
      {children}
    </ChatModelsContext.Provider>
  );
};
