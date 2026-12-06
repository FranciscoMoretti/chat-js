"use client";

import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import * as base from "./ui/base/popover";
import * as radix from "./ui/radix/popover";
import * as sdk from "./ui/ui-sdk/popover";

export const Popover = previewPrimitive<
  Pick<
    ComponentProps<typeof radix.Popover>,
    "children" | "open" | "onOpenChange"
  >
>(base.Popover, radix.Popover, sdk.Popover);

export const PopoverTrigger = previewPrimitive<
  Pick<
    ComponentProps<typeof radix.PopoverTrigger>,
    "children" | "className" | "aria-label" | "title"
  >
>(base.PopoverTrigger, radix.PopoverTrigger, sdk.PopoverTrigger);

export const PopoverContent = previewPrimitive<
  Pick<
    ComponentProps<typeof radix.PopoverContent>,
    "children" | "className" | "ref" | "aria-label" | "align" | "sideOffset"
  >
>(base.PopoverContent, radix.PopoverContent, sdk.PopoverContent);

export const PopoverTitle = previewPrimitive<
  Pick<ComponentProps<typeof radix.PopoverTitle>, "children" | "className">
>(base.PopoverTitle, radix.PopoverTitle, sdk.PopoverTitle);
