import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import * as base from "./ui/base/command";
import * as sdk from "./ui/ui-sdk/command";

export const CommandGroup = previewPrimitive<
  Pick<ComponentProps<typeof base.CommandGroup>, "children" | "heading">
>(base.CommandGroup, base.CommandGroup, sdk.CommandGroup);

export const CommandItem = previewPrimitive<
  Pick<
    ComponentProps<typeof base.CommandItem>,
    "children" | "className" | "keywords" | "value"
  > & { readonly onSelect?: () => void }
>(base.CommandItem, base.CommandItem, sdk.CommandItem);

export const CommandList = previewPrimitive<
  Pick<ComponentProps<"div">, "aria-busy" | "children" | "className">
>(base.CommandList, base.CommandList, sdk.CommandList);

export const CommandDialog = previewPrimitive<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
}>(base.CommandDialog, base.CommandDialog, sdk.CommandDialog);
export const CommandInput = previewPrimitive<{ placeholder: string }>(
  base.CommandInput,
  base.CommandInput,
  sdk.CommandInput
);
export const CommandEmpty = previewPrimitive<{ children: React.ReactNode }>(
  base.CommandEmpty,
  base.CommandEmpty,
  sdk.CommandEmpty
);
export const Command = previewPrimitive<
  Pick<ComponentProps<typeof base.Command>, "children" | "className">
>(base.Command, base.Command, sdk.Command);
