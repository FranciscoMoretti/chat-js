"use client";

import { CaptureModifiedLinks } from "./navigation-context";
import { handleModifiedNavigation } from "@/integrations/navigation";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";

export const WebNavigation = ({
  children,
}: {
  readonly children: ReadonlyReactNode;
}) => (
  <CaptureModifiedLinks value={handleModifiedNavigation()}>
    {children}
  </CaptureModifiedLinks>
);
