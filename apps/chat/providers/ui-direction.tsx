"use client";
import type { ReactNode } from "react";
import { DirectionProvider } from "@/components/ui/direction";

export { TooltipProvider as UiTooltipProvider } from "@/components/ui/tooltip";

export const UiDirection = ({
  direction,
  children,
}: {
  readonly direction: "ltr" | "rtl";
  readonly children: ReactNode;
}) => <DirectionProvider direction={direction}>{children}</DirectionProvider>;
