"use client";
import type { MessageActionItem } from "@/integrations/chat/slots";

import { Hint } from "@/components/hint";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

/** A named message action shared by the toolbar and installed feedback controls. */
export const MessageAction = ({
  tooltip,
  children,
  ...props
}: ComponentProps<typeof Button> & { readonly tooltip: string }) => (
  <Hint
    trigger={
      <Button
        aria-label={tooltip}
        size="icon-sm"
        type="button"
        variant="ghost"
        {...props}
      >
        {children}
      </Button>
    }
  >
    {tooltip}
  </Hint>
);

export const renderMessageAction = ({
  id,
  icon: Icon,
  label,
  disabled,
  pressed,
  onSelect,
}: MessageActionItem) => (
  <MessageAction
    key={id}
    aria-pressed={pressed}
    className="text-muted-foreground hover:bg-accent hover:text-accent-foreground pointer-events-auto! h-7 w-7 p-0"
    data-testid={`message-${id}`}
    disabled={disabled}
    onClick={onSelect}
    tooltip={label}
  >
    <Icon size={14} />
  </MessageAction>
);
