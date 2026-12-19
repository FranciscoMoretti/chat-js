"use client";

import { MessageAction } from "@/components/message-action";
import type { MessageActionItem } from "./slots";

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
