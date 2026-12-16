"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export const ViewerAction = ({
  label,
  icon,
  className,
  onOpen,
  renderTrigger,
  children,
}: {
  readonly onOpen?: () => void;
  readonly renderTrigger?: (open: () => void) => ReactNode;
  readonly label: string;
  readonly icon: ReactNode;
  readonly className?: string;
  readonly children: (close: () => void) => ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  const show = () => {
    onOpen?.();
    setOpen(true);
  };
  return (
    <>
      {renderTrigger ? (
        renderTrigger(show)
      ) : (
        <Button
          aria-label={label}
          title={label}
          size="icon-sm"
          variant="ghost"
          className={className}
          onClick={show}
        >
          {icon}
        </Button>
      )}
      {open &&
        children(() => {
          setOpen(false);
        })}
    </>
  );
};
