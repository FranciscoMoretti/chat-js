import type { ReactNode, ReactElement } from "react";

export interface SearchSurfaceProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: ReactElement<{ children?: ReactNode }>;
  readonly children: ReactNode;
}
