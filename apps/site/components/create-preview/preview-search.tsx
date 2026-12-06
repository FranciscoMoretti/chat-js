import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import * as base from "./ui/base/command";
import * as sdk from "./ui/ui-sdk/command";
import { SearchCommand as BaseSearchCommand } from "./ui/base/search-command";
import { SearchCommand as SdkSearchCommand } from "./ui/ui-sdk/search-command";
import { SearchSurface as BaseSearchSurface } from "./ui/base/search-surface";
import { SearchSurface as RadixSearchSurface } from "./ui/radix/search-surface";
import { SearchSurface as SdkSearchSurface } from "./ui/ui-sdk/search-surface";

export const SearchCommand = previewPrimitive(
  BaseSearchCommand,
  BaseSearchCommand,
  SdkSearchCommand
);
export const SearchSurface = previewPrimitive(
  BaseSearchSurface,
  RadixSearchSurface,
  SdkSearchSurface
);

export const CommandGroup = previewPrimitive<
  Pick<ComponentProps<typeof base.CommandGroup>, "children" | "heading">
>(base.CommandGroup, base.CommandGroup, sdk.CommandGroup);

export const CommandItem = previewPrimitive<
  Pick<
    ComponentProps<typeof base.CommandItem>,
    "children" | "className" | "value"
  > & { readonly onSelect?: () => void }
>(base.CommandItem, base.CommandItem, sdk.CommandItem);

export const CommandList = previewPrimitive<
  Pick<ComponentProps<"div">, "aria-busy" | "children" | "className">
>(base.CommandList, base.CommandList, sdk.CommandList);
