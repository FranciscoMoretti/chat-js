"use client";

import React, { memo } from "react";
import type { ComponentProps } from "react";
import { ModelSettingsLink } from "@/components/chat-slots";
import { LoginCtaBanner } from "@/chatjs/integrations/chat/login-cta-banner";
import { getEnabledFeatures } from "@/chatjs/ui/features-config";
import { useChatModels } from "@/components/chat/model-catalog";
import { useSession } from "@/providers/session-provider";
import { PopoverButton } from "@/components/popover-button";
import { ModelSelectorView } from "@/chatjs/ui/model-selector/model-selector-view";

const enabledFeatures = getEnabledFeatures();

const ConnectedModelSelector = (
  props: Pick<
    ComponentProps<typeof ModelSelectorView>,
    | "options"
    | "fallbackModelName"
    | "selectedModelId"
    | "onModelSelectionChangeAction"
    | "className"
  >
): React.JSX.Element => {
  const { data: session } = useSession();
  const { models, allModels } = useChatModels();
  const isAnonymous = !session?.user;
  return (
    <ModelSelectorView
      {...props}
      PopoverButton={PopoverButton}
      options={isAnonymous ? undefined : props.options}
      chatModels={models}
      allModels={allModels}
      modelsDisabled={isAnonymous}
      enabledFeatures={enabledFeatures}
      footer={!isAnonymous && <ModelSettingsLink surface="picker" />}
      disabledModelsNotice={
        <LoginCtaBanner
          compact
          message="Sign in to unlock all models."
          variant="default"
        />
      }
    />
  );
};
export const ModelSelector = memo(ConnectedModelSelector);
