"use client";
import type { ComponentProps, ReactNode } from "react";
import { ChatApplication } from "./chat-application";
import { useAccountControl } from "../sidebar-user-nav";
import { ChatPlugins } from "@/providers/chat-plugins";
import { EveDeletionProvider } from "../eve/eve-deletion-provider";

const ConnectedProviders = ({ children }: { readonly children: ReactNode }) => (
  <ChatPlugins>
    <EveDeletionProvider>{children}</EveDeletionProvider>
  </ChatPlugins>
);

export const ConnectedChatApplication = ({
  sidebar,
  defaultOpen,
  children,
}: {
  readonly sidebar: Omit<
    ComponentProps<typeof ChatApplication>["sidebar"],
    "account"
  >;
  readonly defaultOpen: boolean;
  readonly children: ReactNode;
}) => (
  <ChatApplication
    frame={{ defaultOpen }}
    Providers={ConnectedProviders}
    sidebar={{ ...sidebar, account: useAccountControl() }}
  >
    {children}
  </ChatApplication>
);
