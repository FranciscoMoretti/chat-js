"use client";

import type { ComponentProps } from "react";
import { previewPrimitive, previewSlot } from "./preview-ui-library";
import * as base from "./ui/base/sidebar";
import * as radix from "./ui/radix/sidebar";

export const { useSidebar } = base;
export const Sidebar = previewPrimitive(base.Sidebar, radix.Sidebar);
export const SidebarProvider = previewPrimitive(
  base.SidebarProvider,
  radix.SidebarProvider
);
export const SidebarTrigger = previewPrimitive<
  Omit<ComponentProps<typeof radix.SidebarTrigger>, "asChild">
>(base.SidebarTrigger, radix.SidebarTrigger);
export const SidebarInset = previewPrimitive(
  base.SidebarInset,
  radix.SidebarInset
);
export const SidebarGroup = previewPrimitive(
  base.SidebarGroup,
  radix.SidebarGroup
);
export const SidebarGroupLabel = previewSlot<ComponentProps<"div">>(
  base.SidebarGroupLabel,
  radix.SidebarGroupLabel
);
export const SidebarMenu = previewPrimitive(
  base.SidebarMenu,
  radix.SidebarMenu
);
export const SidebarMenuItem = previewPrimitive(
  base.SidebarMenuItem,
  radix.SidebarMenuItem
);
export const SidebarMenuAction = previewSlot<
  Omit<ComponentProps<typeof radix.SidebarMenuAction>, "asChild">
>(base.SidebarMenuAction, radix.SidebarMenuAction);
export const SidebarMenuButton = previewSlot<
  Omit<
    ComponentProps<typeof radix.SidebarMenuButton>,
    "asChild" | "tooltip"
  > & {
    readonly tooltip?: string;
  }
>(base.SidebarMenuButton, radix.SidebarMenuButton);
export const SidebarHeader = previewPrimitive(
  base.SidebarHeader,
  radix.SidebarHeader
);
export const SidebarFooter = previewPrimitive(
  base.SidebarFooter,
  radix.SidebarFooter
);
export const SidebarContent = previewPrimitive(
  base.SidebarContent,
  radix.SidebarContent
);
export const SidebarSeparator = previewPrimitive<
  Pick<ComponentProps<"div">, "className">
>(base.SidebarSeparator, radix.SidebarSeparator);
