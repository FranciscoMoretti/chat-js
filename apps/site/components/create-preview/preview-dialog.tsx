"use client";

import type { ComponentProps, ReactNode } from "react";
import { previewPrimitive, previewSlot } from "./preview-ui-library";
import * as base from "./ui/base/dialog";
import * as radix from "./ui/radix/dialog";
import * as sdk from "./ui/ui-sdk/dialog";

export const Dialog = previewPrimitive<{
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly children?: ReactNode;
}>(base.Dialog, radix.Dialog, sdk.Dialog);
export const DialogClose = previewSlot<
  ComponentProps<"button"> & { readonly value?: string }
>(base.DialogClose, radix.DialogClose, sdk.DialogClose);
export const DialogTrigger = previewSlot<ComponentProps<"button">>(
  base.DialogTrigger,
  radix.DialogTrigger,
  sdk.DialogTrigger
);
export const DialogContent = previewPrimitive<
  ComponentProps<"div"> & { readonly showCloseButton?: boolean }
>(base.DialogContent, radix.DialogContent, sdk.DialogContent);
export const DialogDescription = previewPrimitive<ComponentProps<"p">>(
  base.DialogDescription,
  radix.DialogDescription,
  sdk.DialogDescription
);
export const DialogTitle = previewPrimitive<ComponentProps<"h2">>(
  base.DialogTitle,
  radix.DialogTitle,
  sdk.DialogTitle
);
export const DialogHeader = previewPrimitive(
  base.DialogHeader,
  radix.DialogHeader,
  sdk.DialogHeader
);
export const DialogFooter = previewPrimitive(
  base.DialogFooter,
  radix.DialogFooter,
  sdk.DialogFooter
);
export const DialogOverlay = previewPrimitive<
  ComponentProps<"div"> & { readonly forceRender?: boolean }
>(base.DialogOverlay, ({ forceRender, ...props }) =>
  forceRender === true ? null : <radix.DialogOverlay {...props} />
);
