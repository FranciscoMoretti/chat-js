import type { ReactNode } from "react";

// UI SDK reads document direction and scopes tooltips without providers.
export const UiDirection = ({
  children,
}: {
  readonly direction: "ltr" | "rtl";
  readonly children: ReactNode;
}): ReactNode => children;

export const UiTooltipProvider = ({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode => children;
