"use client";

import type { ReactNode } from "react";
import { installedAppPlugins } from "@/chatjs/generated/installed-app-ui";
import { Plugins } from "@/chatjs/core/ui/slots";

export const BoardPlugins = ({
  children,
}: {
  readonly children: ReactNode;
}) => <Plugins plugins={installedAppPlugins}>{children}</Plugins>;
