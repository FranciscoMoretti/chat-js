"use client";
import type { ReactNode } from "react";
import { Plugins } from "@/chatjs/core/ui/slots";
import { installedAppPlugins } from "@/chatjs/generated/installed-app-ui";

export const ChatPlugins = ({ children }: { readonly children: ReactNode }) => (
  <Plugins plugins={installedAppPlugins}>{children}</Plugins>
);
