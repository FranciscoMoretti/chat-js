"use client";

import type { ComponentProps, MouseEventHandler } from "react";
import { previewPrimitive, previewSlot } from "./preview-ui-library";
import * as base from "./ui/base/sidebar";
import * as radix from "./ui/radix/sidebar";
import * as sdk from "./ui/ui-sdk/sidebar";

export const { useSidebar } = base;
export const Sidebar = previewPrimitive(
  base.Sidebar,
  radix.Sidebar,
  sdk.Sidebar
);
export const SidebarProvider = previewPrimitive(
  base.SidebarProvider,
  radix.SidebarProvider,
  sdk.SidebarProvider
);
export const SidebarTrigger = previewPrimitive<
  Omit<ComponentProps<typeof radix.SidebarTrigger>, "asChild" | "onClick"> & {
    readonly onClick?: MouseEventHandler<HTMLElement>;
  }
>(base.SidebarTrigger, radix.SidebarTrigger, sdk.SidebarTrigger);
export const SidebarInset = previewPrimitive(
  base.SidebarInset,
  radix.SidebarInset,
  sdk.SidebarInset
);
export const SidebarGroup = previewPrimitive(
  base.SidebarGroup,
  radix.SidebarGroup,
  sdk.SidebarGroup
);
export const SidebarGroupLabel = previewSlot<ComponentProps<"div">>(
  base.SidebarGroupLabel,
  radix.SidebarGroupLabel,
  sdk.SidebarGroupLabel
);
export const SidebarMenu = previewPrimitive(
  base.SidebarMenu,
  radix.SidebarMenu,
  sdk.SidebarMenu
);
export const SidebarMenuItem = previewPrimitive(
  base.SidebarMenuItem,
  radix.SidebarMenuItem,
  sdk.SidebarMenuItem
);
export const SidebarMenuAction = previewSlot<
  Omit<ComponentProps<typeof radix.SidebarMenuAction>, "asChild">
>(base.SidebarMenuAction, radix.SidebarMenuAction, sdk.SidebarMenuAction);
export const SidebarMenuButton = previewSlot<
  Omit<
    ComponentProps<typeof radix.SidebarMenuButton>,
    "asChild" | "tooltip"
  > & {
    readonly tooltip?: string;
  }
>(base.SidebarMenuButton, radix.SidebarMenuButton, sdk.SidebarMenuButton);
export const SidebarHeader = previewPrimitive(
  base.SidebarHeader,
  radix.SidebarHeader,
  sdk.SidebarHeader
);
export const SidebarFooter = previewPrimitive(
  base.SidebarFooter,
  radix.SidebarFooter,
  sdk.SidebarFooter
);
export const SidebarContent = previewPrimitive(
  base.SidebarContent,
  radix.SidebarContent,
  sdk.SidebarContent
);
export const SidebarSeparator = previewPrimitive<
  Pick<ComponentProps<"div">, "className">
>(base.SidebarSeparator, radix.SidebarSeparator, sdk.SidebarSeparator);
