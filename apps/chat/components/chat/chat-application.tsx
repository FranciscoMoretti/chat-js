"use client";
import { Activity, Fragment } from "react";
import { KeyboardShortcuts } from "../keyboard-shortcuts";
import { ChatSidebar } from "./chat-sidebar";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";
import { cn } from "@/lib/utils";

const ChatWorkspaceContent = ({
  className,
  ...props
}: ComponentProps<typeof SidebarInset>) => (
  <SidebarInset
    data-slot="chat-workspace-content"
    className={cn("[--header-height:calc(var(--spacing)*13)]", className)}
    {...props}
  />
);

/** Hosts supply data, account and navigation effects. The application owns the
 * sidebar, shortcuts and screen placement, including the alternate panel. */
export const ChatApplication = ({
  Providers = Fragment,
  frame,
  sidebar,
  children,
  alternate,
}: {
  readonly Providers?: ComponentType<{ readonly children: ReactNode }>;
  readonly sidebar: ComponentProps<typeof ChatSidebar>;
  readonly frame?: Omit<ComponentProps<typeof SidebarProvider>, "children"> &
    Readonly<Record<`data-${string}`, string | undefined>>;
  readonly children: ReadonlyReactNode;
  readonly alternate?: {
    readonly active: boolean;
    readonly content: ReadonlyReactNode;
  };
}) => (
  <SidebarProvider data-slot="chat-workspace" {...frame}>
    <Providers>
      <KeyboardShortcuts />
      <ChatSidebar {...sidebar} />
      {alternate && (
        <Activity mode={alternate.active ? "visible" : "hidden"}>
          <ChatWorkspaceContent className="min-w-0 overflow-y-auto">
            {alternate.content}
          </ChatWorkspaceContent>
        </Activity>
      )}
      <ChatWorkspaceContent
        hidden={alternate?.active}
        className="h-dvh min-w-0 [&[hidden]]:hidden"
      >
        {children}
      </ChatWorkspaceContent>
    </Providers>
  </SidebarProvider>
);
