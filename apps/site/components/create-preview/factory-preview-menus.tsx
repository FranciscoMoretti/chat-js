"use client";

import type { ComponentProps, ReactNode } from "react";
import { previewPrimitive, previewSlot } from "./preview-ui-library";
import * as baseContext from "./ui/base/context-menu";
import * as baseDropdown from "./ui/base/dropdown-menu";
import * as radixContext from "./ui/radix/context-menu";
import * as radixDropdown from "./ui/radix/dropdown-menu";

interface MenuRoot {
  readonly children?: ReactNode;
  readonly onOpenChange?: (open: boolean) => void;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly modal?: boolean;
}

export const DropdownMenu = previewPrimitive<MenuRoot>(
  baseDropdown.DropdownMenu,
  radixDropdown.DropdownMenu
);
export const DropdownMenuTrigger = previewSlot<ComponentProps<"button">>(
  baseDropdown.DropdownMenuTrigger,
  radixDropdown.DropdownMenuTrigger
);
export const DropdownMenuContent = previewPrimitive<
  Pick<
    ComponentProps<typeof radixDropdown.DropdownMenuContent>,
    "children" | "className" | "align" | "side" | "sideOffset" | "onKeyDown"
  >
>(baseDropdown.DropdownMenuContent, radixDropdown.DropdownMenuContent);
export const DropdownMenuGroup = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className">
>(baseDropdown.DropdownMenuGroup, radixDropdown.DropdownMenuGroup);
type MenuItemProps = Omit<ComponentProps<"div">, "onSelect"> & {
  readonly variant?: "default" | "destructive";
  readonly inset?: boolean;
  readonly disabled?: boolean;
  readonly closeOnClick?: boolean;
};
export const DropdownMenuItem = previewSlot<MenuItemProps>(
  baseDropdown.DropdownMenuItem,
  ({ closeOnClick, ...props }) => (
    <radixDropdown.DropdownMenuItem
      {...props}
      onSelect={(event) => {
        if (closeOnClick === false) {
          event.preventDefault();
        }
      }}
    />
  )
);
export const DropdownMenuSeparator = previewPrimitive<
  Pick<ComponentProps<"div">, "className">
>(baseDropdown.DropdownMenuSeparator, radixDropdown.DropdownMenuSeparator);
export const DropdownMenuLabel = previewPrimitive<
  ComponentProps<"div"> & { readonly inset?: boolean }
>(baseDropdown.DropdownMenuLabel, radixDropdown.DropdownMenuLabel);
export const DropdownMenuSub = previewPrimitive<MenuRoot>(
  baseDropdown.DropdownMenuSub,
  radixDropdown.DropdownMenuSub
);
export const DropdownMenuSubTrigger = previewSlot<
  ComponentProps<"div"> & {
    readonly disabled?: boolean;
    readonly inset?: boolean;
  }
>(baseDropdown.DropdownMenuSubTrigger, radixDropdown.DropdownMenuSubTrigger);
export const DropdownMenuSubContent = previewPrimitive<
  Pick<
    ComponentProps<typeof radixDropdown.DropdownMenuSubContent>,
    "children" | "className" | "sideOffset"
  >
>(baseDropdown.DropdownMenuSubContent, radixDropdown.DropdownMenuSubContent);
export const DropdownMenuCheckboxItem = previewSlot<
  Omit<ComponentProps<"div">, "onSelect"> & {
    readonly checked?: boolean;
    readonly disabled?: boolean;
    readonly onCheckedChange?: (checked: boolean) => void;
    readonly closeOnClick?: boolean;
  }
>(baseDropdown.DropdownMenuCheckboxItem, ({ closeOnClick, ...props }) => (
  <radixDropdown.DropdownMenuCheckboxItem
    {...props}
    onSelect={(event) => {
      if (closeOnClick === false) {
        event.preventDefault();
      }
    }}
  />
));
export const DropdownMenuRadioGroup = previewPrimitive<{
  readonly children?: ReactNode;
  readonly value?: string;
  readonly onValueChange?: (value: string) => void;
}>(baseDropdown.DropdownMenuRadioGroup, radixDropdown.DropdownMenuRadioGroup);
export const DropdownMenuRadioItem = previewSlot<
  Omit<ComponentProps<"div">, "onSelect"> & {
    readonly value: string;
    readonly disabled?: boolean;
    readonly inset?: boolean;
  }
>(baseDropdown.DropdownMenuRadioItem, radixDropdown.DropdownMenuRadioItem);
export const DropdownMenuPortal = previewPrimitive<{
  readonly children?: ReactNode;
}>(baseDropdown.DropdownMenuPortal, radixDropdown.DropdownMenuPortal);

export const ContextMenu = previewPrimitive<MenuRoot>(
  baseContext.ContextMenu,
  radixContext.ContextMenu
);
export const ContextMenuTrigger = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className">
>(baseContext.ContextMenuTrigger, radixContext.ContextMenuTrigger);
export const ContextMenuContent = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className">
>(baseContext.ContextMenuContent, radixContext.ContextMenuContent);
export const ContextMenuItem = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className" | "onClick" | "title">
>(baseContext.ContextMenuItem, radixContext.ContextMenuItem);
export const ContextMenuSeparator = previewPrimitive<
  Pick<ComponentProps<"div">, "className">
>(baseContext.ContextMenuSeparator, radixContext.ContextMenuSeparator);
