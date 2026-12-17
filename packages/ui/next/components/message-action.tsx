"use client";

import { cn } from "@/lib/utils";
import { Hint } from "@/components/hint";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

/** A named message action shared by the toolbar and installed feedback controls. */
export const MessageAction = ({
  tooltip,
  children,
  className,
  disabled = false,
  onClick,
  ...props
}: ComponentProps<typeof Button> & { readonly tooltip: string }) => (
  <Hint
    trigger={
      <Button
        aria-label={tooltip}
        aria-disabled={disabled}
        className={cn("aria-disabled:opacity-50", className)}
        onClick={disabled ? undefined : onClick}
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
