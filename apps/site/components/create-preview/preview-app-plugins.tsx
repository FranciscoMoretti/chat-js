"use client";

import type { ReactNode } from "react";
import type { UiPlugin } from "@/chatjs/core/ui/slots";
import { Plugins } from "@/chatjs/core/ui/slots";

export const PreviewAppPlugins = ({
  clients,
  enabled,
  children,
}: {
  readonly clients: readonly UiPlugin[];
  readonly enabled: readonly string[];
  readonly children: ReactNode;
}) => (
  <Plugins
    plugins={clients.filter(
      ({ id }) => enabled.includes(id) || enabled.includes(`@chatjs/${id}`)
    )}
  >
    {children}
  </Plugins>
);
