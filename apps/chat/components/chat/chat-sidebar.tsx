"use client";
import { useRouter } from "next/navigation";
import { Suspense, use } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { ComponentProps } from "react";
import { AccountMenu } from "../account-menu";
import { EveHistoryList } from "../eve/eve-history-list";
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarSeparator,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
  SidebarGroup,
} from "@/components/ui/sidebar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SidebarTopRow } from "@/components/sidebar-top-row";
import { NewChatButton } from "@/components/new-chat-button";
import {
  SidebarSections,
  SidebarActions,
  ModelSettingsLink,
} from "@/integrations/chat/slots";

import { SidebarLink } from "@/components/navigation-links";

type Owner = string | undefined;
type InitialHistory = ComponentProps<typeof EveHistoryList>["initialPage"];
interface SidebarData {
  readonly ownerId: Owner;
  readonly history: InitialHistory;
}

const HeaderItems = ({
  owner,
  onChatSelect,
}: {
  readonly owner: Owner | Promise<Owner>;
  readonly onChatSelect?: (id: string) => void;
}) => {
  const { setOpenMobile } = useSidebar();
  const router = useRouter();
  const ownerId =
    typeof owner === "string" || owner === undefined ? owner : use(owner);
  return (
    <SidebarActions
      render={(action) => {
        const { icon: Icon, label } = action;
        if ("href" in action) {
          return (
            <SidebarMenuItem>
              <SidebarLink
                href={action.href}
                onNavigate={() => {
                  setOpenMobile(false);
                }}
              >
                <Icon />
                <span>{label}</span>
              </SidebarLink>
            </SidebarMenuItem>
          );
        }
        const button = (
          <SidebarMenuButton
            tooltip={label}
            onClick={"onSelect" in action ? action.onSelect : undefined}
          >
            <Icon className="size-4" />
            <span>{label}</span>
            {action.shortcut !== undefined && (
              <span className="text-muted-foreground ml-auto text-xs">
                {action.shortcut}
              </span>
            )}
          </SidebarMenuButton>
        );
        return (
          <SidebarMenuItem>
            {"wrapTrigger" in action ? action.wrapTrigger(button) : button}
          </SidebarMenuItem>
        );
      }}
      key={ownerId ?? "anonymous"}
      ownerId={ownerId}
      onChatSelect={(id) => {
        setOpenMobile(false);
        if (onChatSelect) {
          onChatSelect(id);
        } else {
          router.push(`/chat/${id}`);
        }
      }}
    />
  );
};
const History = ({
  data,
}: {
  readonly data: SidebarData | Promise<SidebarData>;
}) => {
  const resolved = "then" in data ? use(data) : data;
  return resolved.ownerId === undefined ? null : (
    <EveHistoryList
      key={resolved.ownerId}
      ownerId={resolved.ownerId}
      initialPage={resolved.history}
    />
  );
};
const HistorySkeleton = () => (
  <SidebarGroup>
    <div className="flex flex-col gap-2 px-2">
      <Skeleton className="h-7 w-full" />
      <Skeleton className="h-7 w-5/6" />
      <Skeleton className="h-7 w-4/5" />
      <Skeleton className="h-7 w-full" />
    </div>
  </SidebarGroup>
);

/** Standard application composition. Inputs describe data and effects; application markup is owned here. */
export const ChatSidebar = ({
  direction = "ltr",
  ownerId,
  history,
  account,
  chatId,
  onProjectSelect,
  onChatSelect,
}: {
  readonly direction?: "ltr" | "rtl";
  readonly ownerId?: Owner | Promise<Owner>;
  readonly history: SidebarData | Promise<SidebarData>;
  readonly account: ComponentProps<typeof AccountMenu>;
  readonly onChatSelect?: (id: string) => void;
  readonly chatId?: string;
  readonly onProjectSelect?: (id: string) => void;
}) => (
  <Sidebar
    className="grid max-h-dvh grid-rows-[auto_1fr_auto] border-x-0"
    side={direction === "rtl" ? "right" : "left"}
    dir={direction}
    collapsible="icon"
  >
    <SidebarHeader className="shrink-0">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarTopRow />
        </SidebarMenuItem>
        <SidebarMenuItem>
          <NewChatButton />
        </SidebarMenuItem>
        <Suspense
          fallback={
            <SidebarMenuItem>
              <Skeleton className="h-8 w-full" />
            </SidebarMenuItem>
          }
        >
          <HeaderItems owner={ownerId} onChatSelect={onChatSelect} />
        </Suspense>
        <ModelSettingsLink
          render={({ href, label, icon: Icon }) => (
            <SidebarMenuItem>
              <SidebarLink tooltip={label} aria-label={label} href={href}>
                <Icon className="size-4" />
                <span className="group-data-[collapsible=icon]:hidden">
                  {label}
                </span>
              </SidebarLink>
            </SidebarMenuItem>
          )}
        />
      </SidebarMenu>
    </SidebarHeader>
    <SidebarSeparator className="data-horizontal:w-auto" />
    <ScrollArea className="relative flex-1 overflow-y-auto">
      <SidebarContent className="max-w-(--sidebar-width) pr-2 group-data-[collapsible=icon]:hidden">
        <SidebarSections chatId={chatId} onProjectSelect={onProjectSelect} />
        <Suspense fallback={<HistorySkeleton />}>
          <History data={history} />
        </Suspense>
      </SidebarContent>
    </ScrollArea>
    <SidebarSeparator className="data-horizontal:w-auto" />
    <SidebarFooter>
      <AccountMenu {...account} />
    </SidebarFooter>
  </Sidebar>
);
