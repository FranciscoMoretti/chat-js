"use client";
import { Activity } from "react";
import type { ComponentProps } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";
import { cn } from "@/lib/utils";

export const ChatWorkspaceProvider = (
  props: ComponentProps<typeof SidebarProvider>
) => <SidebarProvider data-slot="chat-workspace" {...props} />;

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

export const ChatWorkspace = ({
  sidebar,
  children,
  alternate,
}: {
  readonly sidebar: ReadonlyReactNode;
  readonly children: ReadonlyReactNode;
  readonly alternate?: {
    readonly active: boolean;
    readonly content: ReadonlyReactNode;
  };
}) => (
  <>
    {sidebar}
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
  </>
);
