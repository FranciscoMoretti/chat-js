"use client";

import type { ComponentProps, ReactNode } from "react";
import { previewPrimitive, previewSlot } from "./preview-ui-library";
import * as baseContext from "./ui/base/context-menu";
import * as baseDropdown from "./ui/base/dropdown-menu";
import * as radixContext from "./ui/radix/context-menu";
import * as radixDropdown from "./ui/radix/dropdown-menu";
import * as sdkContext from "./ui/ui-sdk/context-menu";
import * as sdkDropdown from "./ui/ui-sdk/dropdown-menu";

interface MenuRoot {
  readonly children?: ReactNode;
  readonly onOpenChange?: (open: boolean) => void;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly modal?: boolean;
}

export const DropdownMenu = previewPrimitive<MenuRoot>(
  baseDropdown.DropdownMenu,
  radixDropdown.DropdownMenu,
  sdkDropdown.DropdownMenu
);
export const DropdownMenuTrigger = previewSlot<ComponentProps<"button">>(
  baseDropdown.DropdownMenuTrigger,
  radixDropdown.DropdownMenuTrigger,
  sdkDropdown.DropdownMenuTrigger
);
export const DropdownMenuContent = previewPrimitive<
  Pick<
    ComponentProps<typeof radixDropdown.DropdownMenuContent>,
    "children" | "className" | "align" | "side" | "sideOffset" | "onKeyDown"
  >
>(
  baseDropdown.DropdownMenuContent,
  radixDropdown.DropdownMenuContent,
  sdkDropdown.DropdownMenuContent
);
export const DropdownMenuGroup = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className">
>(
  baseDropdown.DropdownMenuGroup,
  radixDropdown.DropdownMenuGroup,
  sdkDropdown.DropdownMenuGroup
);
interface MenuActionProps {
  readonly onClick?: (event: Pick<Event, "stopPropagation">) => void;
  readonly onSelect?: () => void;
}
type MenuItemProps = Omit<ComponentProps<"div">, "onClick" | "onSelect"> &
  MenuActionProps & {
    readonly variant?: "default" | "destructive";
    readonly inset?: boolean;
    readonly disabled?: boolean;
    readonly closeOnClick?: boolean;
  };
export const DropdownMenuItem = previewSlot<MenuItemProps>(
  ({ onClick, onSelect, ...props }) => (
    <baseDropdown.DropdownMenuItem {...props} onClick={onSelect ?? onClick} />
  ),
  ({ closeOnClick, onClick, onSelect, ...props }) => (
    <radixDropdown.DropdownMenuItem
      {...props}
      onClick={onSelect ? undefined : onClick}
      onSelect={(event) => {
        if (closeOnClick === false) {
          event.preventDefault();
        }
        onSelect?.();
      }}
    />
  ),
  ({ closeOnClick, onClick, onSelect, ...props }) => (
    <sdkDropdown.DropdownMenuItem
      {...props}
      closeOnSelect={closeOnClick}
      onSelect={onSelect ?? onClick}
    />
  )
);
export const DropdownMenuSeparator = previewPrimitive<
  Pick<ComponentProps<"div">, "className">
>(
  baseDropdown.DropdownMenuSeparator,
  radixDropdown.DropdownMenuSeparator,
  sdkDropdown.DropdownMenuSeparator
);
export const DropdownMenuLabel = previewPrimitive<
  ComponentProps<"div"> & { readonly inset?: boolean }
>(
  baseDropdown.DropdownMenuLabel,
  radixDropdown.DropdownMenuLabel,
  sdkDropdown.DropdownMenuLabel
);
export const DropdownMenuSub = previewPrimitive<MenuRoot>(
  baseDropdown.DropdownMenuSub,
  radixDropdown.DropdownMenuSub,
  sdkDropdown.DropdownMenuSub
);
export const DropdownMenuSubTrigger = previewSlot<
  ComponentProps<"div"> & {
    readonly disabled?: boolean;
    readonly inset?: boolean;
  }
>(
  baseDropdown.DropdownMenuSubTrigger,
  radixDropdown.DropdownMenuSubTrigger,
  sdkDropdown.DropdownMenuSubTrigger
);
export const DropdownMenuSubContent = previewPrimitive<
  Pick<
    ComponentProps<typeof radixDropdown.DropdownMenuSubContent>,
    "children" | "className" | "sideOffset"
  >
>(
  baseDropdown.DropdownMenuSubContent,
  radixDropdown.DropdownMenuSubContent,
  sdkDropdown.DropdownMenuSubContent
);
export const DropdownMenuCheckboxItem = previewSlot<
  Omit<ComponentProps<"div">, "onClick" | "onSelect"> & {
    readonly checked?: boolean;
    readonly disabled?: boolean;
    readonly onClick?: () => void;
    readonly onCheckedChange?: (checked: boolean) => void;
    readonly closeOnClick?: boolean;
  }
>(
  baseDropdown.DropdownMenuCheckboxItem,
  ({ closeOnClick, ...props }) => (
    <radixDropdown.DropdownMenuCheckboxItem
      {...props}
      onSelect={(event) => {
        if (closeOnClick === false) {
          event.preventDefault();
        }
      }}
    />
  ),
  ({ closeOnClick, onClick, onCheckedChange, ...props }) => (
    <sdkDropdown.DropdownMenuCheckboxItem
      {...props}
      closeOnSelect={closeOnClick}
      onCheckedChange={onCheckedChange ?? onClick}
    />
  )
);
export const DropdownMenuRadioGroup = previewPrimitive<{
  readonly children?: ReactNode;
  readonly value?: string;
  readonly onValueChange?: (value: string) => void;
}>(
  baseDropdown.DropdownMenuRadioGroup,
  radixDropdown.DropdownMenuRadioGroup,
  sdkDropdown.DropdownMenuRadioGroup
);
export const DropdownMenuRadioItem = previewSlot<
  Omit<ComponentProps<"div">, "onSelect"> & {
    readonly value: string;
    readonly disabled?: boolean;
    readonly inset?: boolean;
  }
>(
  baseDropdown.DropdownMenuRadioItem,
  radixDropdown.DropdownMenuRadioItem,
  sdkDropdown.DropdownMenuRadioItem
);
export const ContextMenu = previewPrimitive<MenuRoot>(
  baseContext.ContextMenu,
  radixContext.ContextMenu,
  sdkContext.ContextMenu
);
export const ContextMenuTrigger = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className">
>(
  baseContext.ContextMenuTrigger,
  radixContext.ContextMenuTrigger,
  sdkContext.ContextMenuTrigger
);
export const ContextMenuContent = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className">
>(
  baseContext.ContextMenuContent,
  radixContext.ContextMenuContent,
  sdkContext.ContextMenuContent
);
export const ContextMenuItem = previewPrimitive<
  Pick<ComponentProps<"div">, "children" | "className" | "title"> &
    MenuActionProps
>(
  ({ onClick, onSelect, ...props }) => (
    <baseContext.ContextMenuItem {...props} onClick={onSelect ?? onClick} />
  ),
  radixContext.ContextMenuItem,
  ({ onClick, onSelect, ...props }) => (
    <sdkContext.ContextMenuItem {...props} onSelect={onSelect ?? onClick} />
  )
);
export const ContextMenuSeparator = previewPrimitive<
  Pick<ComponentProps<"div">, "className">
>(
  baseContext.ContextMenuSeparator,
  radixContext.ContextMenuSeparator,
  sdkContext.ContextMenuSeparator
);
