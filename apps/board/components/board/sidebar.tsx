"use client";

import Image from "next/image";
import boardIcon from "../../app/icon.svg";
import { channelLabel } from "../../lib/workspace/channel";
import type { WorkspaceChannel } from "../../lib/workspace/channel";
import { useState } from "react";
import { toast } from "sonner";
import { BoardSidebarAgents } from "@/integrations/board/slots";
import type { BoardMember } from "../../lib/workspace/member";
import { isDirectChannel } from "../../lib/workspace/direct";
import type { ComponentProps } from "react";
import { ChannelMenuItems } from "./channel-details";
import type { BoardClient } from "../../lib/board/client/transport";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
} from "@/components/ui/dropdown-menu";
import { AccountMenu } from "@/components/account-menu";
import {
  Ellipsis,
  CircleDot,
  ListFilter,
  ListTodo,
  Plus,
  Pin,
  Clock,
  Search,
} from "@/components/app-icons";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuAction,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import type { BoardLocation } from "../../lib/board/client/location";
import { WorkspaceSwitcher } from "./workspace-switcher";
import type { WorkspaceMenu } from "./workspace-switcher";
import { ChannelGlyph } from "./channel-glyph";

type BeginAgentNavigation = () => { signal: AbortSignal; finish: () => void };

const AgentSection = ({
  board,
  channels,
  members,
  location,
  refresh,
  open,
  beginAgentNavigation,
  workspaceMenu,
  onOpenSettings,
  closeMobile,
}: {
  board: BoardClient;
  channels: WorkspaceChannel[];
  members: readonly BoardMember[];
  location: BoardLocation;
  refresh: () => void;
  open: (location: BoardLocation) => void;
  beginAgentNavigation: BeginAgentNavigation;
  workspaceMenu?: WorkspaceMenu;
  onOpenSettings?: (section: string) => void;
  closeMobile: () => void;
}) => {
  if (!board.capabilities.watcher) {
    return null;
  }
  const openAgent = async (path: string, signal: AbortSignal) => {
    try {
      if (!channels.some((item) => item.path === path)) {
        await board.createChannel(path);
        refresh();
      }
      if (signal.aborted) {
        return;
      }
      const conversation = await board.threads(
        { channel: path, limit: 1 },
        signal
      );
      if (!signal.aborted) {
        open({
          view: "channel",
          channel: path,
          thread: conversation.threads[0]?.message.id,
        });
      }
    } catch {
      if (signal.aborted) {
        return;
      }
      const latest = await board.channels(signal).catch(() => []);
      if (signal.aborted) {
        return;
      }
      if (latest.some((item) => item.path === path)) {
        refresh();
        open({ view: "channel", channel: path });
      } else {
        toast.error("Could not open the direct message. Try again.");
      }
    }
  };
  return (
    <BoardSidebarAgents
      agents={members}
      active={location.channel}
      onOpen={(agent) => {
        if (agent.direct !== undefined) {
          const { signal, finish } = beginAgentNavigation();
          void openAgent(agent.direct, signal).finally(finish);
        }
      }}
      onTasks={(agent) => {
        open({ view: "tasks", for: agent.actor });
      }}
      onManage={
        onOpenSettings
          ? () => {
              closeMobile();
              onOpenSettings("agents");
            }
          : undefined
      }
      manageHref={
        workspaceMenu?.active.role === "owner"
          ? `/settings?workspace=${workspaceMenu.active.id}#agents`
          : undefined
      }
    />
  );
};

export const BoardSidebar = ({
  menu: workspaceMenu,
  name,
  board,
  refresh,
  onDetails,
  account,
  channels,
  members,
  onOpenSettings,
  unread,
  hasScheduledMessages,
  count,
  moreTasks,
  onJump,
  location,
  navigate,
  beginAgentNavigation,
  onSearch,
  onCreateChannel,
  loading,
}: {
  menu?: WorkspaceMenu;
  name: string;
  board: BoardClient;
  refresh: () => void;
  onDetails: (channel: string) => void;
  account: ComponentProps<typeof AccountMenu>;
  channels: WorkspaceChannel[];
  members: readonly BoardMember[];
  onOpenSettings?: (section: string) => void;
  unread: number;
  hasScheduledMessages: boolean;
  count?: number;
  moreTasks: boolean;
  onJump: () => void;
  location: BoardLocation;
  navigate: (location: BoardLocation) => void;
  beginAgentNavigation: BeginAgentNavigation;
  onSearch?: () => void;
  onCreateChannel?: () => void;
  loading: boolean;
}) => {
  const { setOpenMobile } = useSidebar();
  const open = (next: BoardLocation) => {
    navigate(next);
    setOpenMobile(false);
  };
  const order = ["general", "engineering", "design"];
  const rank = (path: string) => {
    const index = order.indexOf(path.split("/").slice(1).join("/"));
    return index === -1 ? order.length : index;
  };
  const sharedChannels = channels.filter(({ path }) => !isDirectChannel(path));
  const orderedChannels =
    workspaceMenu?.active.capabilities.personal === true
      ? sharedChannels.toSorted((a, b) => rank(a.path) - rank(b.path))
      : sharedChannels;
  const hidden = sharedChannels.filter(({ position }) => position === "hidden");
  const [menu, setMenu] = useState<string>();
  const renderChannel = (channel: WorkspaceChannel) => {
    const { path, details, position } = channel;
    return (
      <SidebarMenuItem key={path}>
        <SidebarMenuButton
          isActive={location.view === "channel" && location.channel === path}
          onClick={() => {
            open({ view: "channel", channel: path });
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu(path);
          }}
          title={path}
        >
          {position === "pinned" ? <Pin /> : <ChannelGlyph />}
          <span className="truncate">{channelLabel(path, details)}</span>
          {path.split("/").length > 2 && (
            <span className="text-muted-foreground ms-auto truncate text-xs">
              {path.split("/").slice(1, -1).join("/")}
            </span>
          )}
        </SidebarMenuButton>
        <DropdownMenu
          open={menu === path}
          onOpenChange={(next) => {
            setMenu(next ? path : undefined);
          }}
        >
          <DropdownMenuTrigger
            render={<SidebarMenuAction showOnHover />}
            aria-label={`Actions for #${channelLabel(path, details)}`}
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-52" align="start">
            <ChannelMenuItems
              channel={channel}
              board={board}
              refresh={refresh}
              onDetails={() => {
                setOpenMobile(false);
                onDetails(path);
              }}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    );
  };
  const activity = (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={location.view === "activity"}
        onClick={() => {
          open({ view: "activity" });
        }}
      >
        <ListFilter />
        <span>Activity</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
  return (
    <Sidebar variant="sidebar" collapsible="offcanvas">
      <SidebarHeader className="gap-3 border-b p-3">
        {workspaceMenu ? (
          <WorkspaceSwitcher {...workspaceMenu} />
        ) : (
          <div className="flex items-center gap-2 px-1 pt-1">
            <Image
              alt=""
              className="size-8 shrink-0"
              height={32}
              src={boardIcon}
              width={32}
            />
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold">
                {name}
              </span>
              {name !== "Board" && (
                <span className="text-muted-foreground block text-xs">
                  Board
                </span>
              )}
            </div>
          </div>
        )}

        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="bg-sidebar-accent"
              onClick={() => {
                setOpenMobile(false);
                (onSearch ?? onJump)();
              }}
            >
              <Search />
              <span>{onSearch ? "Search Board" : "Jump to…"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {!workspaceMenu && activity}
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={location.view === "inbox"}
                onClick={() => {
                  open({ view: "inbox" });
                }}
              >
                <CircleDot />
                <span>Inbox</span>
                {unread > 0 && (
                  <span
                    className="bg-primary text-primary-foreground ms-auto rounded-full px-1.5 text-xs"
                    aria-label={`${unread} unread`}
                  >
                    {unread}
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={location.view === "tasks"}
                onClick={() => {
                  open({ view: "tasks" });
                }}
              >
                <ListTodo />
                <span>Tasks</span>
                {count !== undefined && count > 0 && (
                  <span
                    aria-hidden
                    className="text-muted-foreground ms-auto text-xs tabular-nums"
                  >
                    {count}
                    {moreTasks ? "+" : ""}
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
            {workspaceMenu && activity}
            {hasScheduledMessages && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={location.view === "schedules"}
                  onClick={() => {
                    open({ view: "schedules" });
                  }}
                >
                  <Clock />
                  <span>Scheduled</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <div className="flex items-center justify-between">
            <SidebarGroupLabel>Channels</SidebarGroupLabel>
            {onCreateChannel && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="New channel"
                onClick={onCreateChannel}
              >
                <Plus />
              </Button>
            )}
          </div>
          <SidebarMenu>
            {orderedChannels
              .filter(({ position }) => position === "pinned")
              .map(renderChannel)}
            {orderedChannels
              .filter(
                ({ position }) => position !== "hidden" && position !== "pinned"
              )
              .map(renderChannel)}
            {!sharedChannels.length && (
              <p className="text-muted-foreground px-2 text-xs">
                {loading ? "Loading channels…" : "No channels yet."}
              </p>
            )}
          </SidebarMenu>
          {workspaceMenu?.active.role === "owner" && (
            <SidebarMenuButton
              render={
                <a
                  aria-label="Invite people"
                  href={`/settings?workspace=${workspaceMenu.active.id}#members`}
                />
              }
            >
              <Plus />
              Invite people
            </SidebarMenuButton>
          )}
          {hidden.length > 0 && (
            <details className="mt-2">
              <summary className="text-muted-foreground cursor-pointer px-2 py-1 text-xs">
                Hidden channels ({hidden.length})
              </summary>
              <SidebarMenu>{hidden.map(renderChannel)}</SidebarMenu>
            </details>
          )}
        </SidebarGroup>
        <AgentSection
          board={board}
          channels={channels}
          members={members}
          location={location}
          refresh={refresh}
          open={open}
          beginAgentNavigation={beginAgentNavigation}
          workspaceMenu={workspaceMenu}
          onOpenSettings={onOpenSettings}
          closeMobile={() => {
            setOpenMobile(false);
          }}
        />
      </SidebarContent>
      <SidebarFooter
        className="border-t"
        onClickCapture={(event) => {
          // Next client navigation bypasses the tab's beforeunload warning.
          if (
            board.preview ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            !(event.target instanceof Element)
          ) {
            return;
          }
          const link = event.target.closest("a");
          if (link?.pathname === "/settings" && board.hasLiveClaims()) {
            event.preventDefault();
            window.location.assign(link.href);
          }
        }}
      >
        <AccountMenu {...account} />
      </SidebarFooter>
    </Sidebar>
  );
};
