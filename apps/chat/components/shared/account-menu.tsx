"use client";

import {
  AccountMenuTrigger,
  AccountMenuContent,
} from "@/components/sidebar-menus";
import { ChevronsUpDown, LogIn, LogOut } from "@/components/app-icons";
import { ThemeIcon } from "@/components/icons";
import React from "react";

import type { JSX as ReactJSX, ReactNode } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

import { cn } from "@/lib/utils";

const USER_INITIALS_LENGTH = 2;

export const AccountMenu = ({
  user,
  summary,
  menuItems,
  isPending,
  theme,
  onThemeChange,
  onSignIn,
  onSignOut,
}: {
  readonly user:
    | Readonly<{ email: string; name?: string | null; image?: string | null }>
    | undefined;
  readonly summary?: ReactNode;
  readonly menuItems?: ReactNode;
  readonly isPending: boolean;
  readonly theme: string | undefined;
  readonly onThemeChange: (theme: string) => void;
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
}): ReactJSX.Element => {
  const { isMobile, state } = useSidebar();
  const isDesktopCollapsed = !isMobile && state === "collapsed";
  if (isPending) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <div
            aria-hidden="true"
            className="flex h-12 items-center gap-2 rounded-md p-2"
          >
            <div className="bg-sidebar-accent size-8 animate-pulse rounded-lg" />
            <div className="grid flex-1 gap-1 group-data-[collapsible=icon]:hidden">
              <div className="bg-sidebar-accent h-3 w-20 animate-pulse rounded" />
              <div className="bg-sidebar-accent h-3 w-28 animate-pulse rounded" />
            </div>
          </div>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  if (!user) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            onClick={() => {
              onSignIn();
            }}
          >
            <LogIn className="size-4" />
            <span>Sign in</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  const accountName =
    typeof user.name === "string" && user.name !== "" ? user.name : user.email;
  const displayName = accountName || "User";
  const userInitials = displayName.slice(0, USER_INITIALS_LENGTH).toUpperCase();
  const { image: userImage } = user;
  const avatarImageSrc =
    typeof userImage === "string" && userImage !== ""
      ? userImage
      : `https://avatar.vercel.sh/${user.email}`;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <AccountMenuTrigger collapsed={isDesktopCollapsed}>
            <Avatar
              className={cn(
                "size-8 rounded-lg",
                isDesktopCollapsed && "size-6"
              )}
            >
              <AvatarImage alt={displayName} src={avatarImageSrc} />
              <AvatarFallback className="rounded-lg">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            <div
              className={cn(
                "grid flex-1 text-left text-sm leading-tight",
                isDesktopCollapsed && "hidden"
              )}
            >
              <span className="truncate font-medium">{accountName}</span>
              {summary}
            </div>
            <ChevronsUpDown
              className={cn("ml-auto size-4", isDesktopCollapsed && "hidden")}
            />
          </AccountMenuTrigger>
          <AccountMenuContent side={isMobile ? "bottom" : "right"}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar className="h-8 w-8 rounded-lg">
                    <AvatarImage alt={displayName} src={avatarImageSrc} />
                    <AvatarFallback className="rounded-lg">
                      {userInitials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold">
                      {accountName}
                    </span>
                    <span className="truncate text-xs">{user.email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {menuItems}
              <DropdownMenuItem
                onClick={() => {
                  onThemeChange(theme === "light" ? "dark" : "light");
                }}
              >
                <ThemeIcon className="mr-2 size-4" />
                Toggle Theme
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => {
                  onSignOut();
                }}
              >
                <LogOut className="mr-2 size-4" />
                Log out
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </AccountMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
};
