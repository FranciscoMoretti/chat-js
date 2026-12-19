"use client";

import type { ReactNode } from "react";
import { installedAppPlugins } from "@/chatjs/generated/installed-app-ui";
import { boardUi } from "@/integrations/board-ui";
import { Plugins } from "@/chatjs/core/ui/slots";

const plugins = [...installedAppPlugins, ...boardUi];

export const BoardPlugins = ({ children }: { children: ReactNode }) => (
  <Plugins plugins={plugins}>{children}</Plugins>
);
