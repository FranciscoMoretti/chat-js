"use client";

import React, { memo } from "react";
import type { ComponentProps } from "react";
import { ChevronRight } from "@/components/app-icons";
import { InternalLink } from "@/components/internal-link";
import { buttonVariants } from "@/components/ui/button";
import { ModelSettingsLink } from "@/integrations/chat/slots";
import { LoginCtaBanner } from "@/chatjs/integrations/chat/login-cta-banner";
import { getEnabledFeatures } from "@/chatjs/ui/features-config";
import { useChatModels } from "@/components/chat/model-catalog";
import { useSession } from "@/providers/session-provider";
import { PopoverButton } from "@/chatjs/ui/popover-button";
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
      footer={
        !isAnonymous && (
          <ModelSettingsLink
            render={({ href, label }) => (
              <div className="border-t p-2">
                <InternalLink
                  href={href}
                  className={buttonVariants({
                    className: "w-full justify-between",
                    size: "sm",
                    variant: "ghost",
                  })}
                >
                  Manage {label.toLowerCase()}
                  <ChevronRight className="h-4 w-4" />
                </InternalLink>
              </div>
            )}
          />
        )
      }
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
