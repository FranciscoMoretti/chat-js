import React, { memo } from "react";

import { TableCell, TableRow } from "@/components/ui/table";
import { AVAILABLE_FEATURES } from "@/chatjs/ui/features-config";
import { ModelLogo } from "@/chatjs/ui/model-logo";

import { Switch } from "@/components/ui/switch";

import { cn } from "@/lib/utils";

const ModelRowComponent = ({
  model,
  isEnabled,
  onToggle,
}: {
  readonly model: {
    readonly id: string;
    readonly owned_by: string;
    readonly name: string;
    readonly reasoning?: boolean;
  };
  readonly isEnabled: boolean;
  readonly onToggle: (modelId: string, isEnabled: boolean) => void;
}) => {
  const ReasoningIcon = AVAILABLE_FEATURES.reasoning.icon;

  return (
    <TableRow>
      <TableCell className="w-full py-2.5 pl-0 whitespace-normal">
        <div className="flex items-center gap-2.5">
          <ModelLogo provider={model.owned_by} />
          <span className="text-sm font-medium">{model.name}</span>
          {}
          {model.reasoning === true && (
            <ReasoningIcon
              aria-label={AVAILABLE_FEATURES.reasoning.description}
              className={cn(
                "text-muted-foreground size-3.5",
                isEnabled && "text-foreground"
              )}
            />
          )}
          {}
        </div>
      </TableCell>
      <TableCell className="py-2.5 pr-0">
        <Switch
          aria-label={
            model.reasoning === true ? `${model.name} (reasoning)` : model.name
          }
          checked={isEnabled}
          onCheckedChange={() => {
            onToggle(model.id, isEnabled);
          }}
        />
      </TableCell>
    </TableRow>
  );
};

const ModelRow = memo(ModelRowComponent);

ModelRow.displayName = "PureModelRow";
export { ModelRow };
