"use client";

import type { ComponentProps, ReactNode } from "react";
import { previewPrimitive, previewSlot } from "./preview-ui-library";
import * as base from "./ui/base/dialog";
import * as radix from "./ui/radix/dialog";

export const Dialog = previewPrimitive<{
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly children?: ReactNode;
}>(base.Dialog, radix.Dialog);
export const DialogClose = previewSlot<ComponentProps<"button">>(
  base.DialogClose,
  radix.DialogClose
);
export const DialogTrigger = previewSlot<ComponentProps<"button">>(
  base.DialogTrigger,
  radix.DialogTrigger
);
export const DialogContent = previewPrimitive<
  ComponentProps<"div"> & { readonly showCloseButton?: boolean }
>(base.DialogContent, radix.DialogContent);
export const DialogDescription = previewPrimitive<ComponentProps<"p">>(
  base.DialogDescription,
  radix.DialogDescription
);
export const DialogTitle = previewPrimitive<ComponentProps<"h2">>(
  base.DialogTitle,
  radix.DialogTitle
);
export const DialogHeader = previewPrimitive(
  base.DialogHeader,
  radix.DialogHeader
);
export const DialogFooter = previewPrimitive(
  base.DialogFooter,
  radix.DialogFooter
);
export const DialogOverlay = previewPrimitive<
  ComponentProps<"div"> & { readonly forceRender?: boolean }
>(base.DialogOverlay, ({ forceRender, ...props }) =>
  forceRender === true ? null : <radix.DialogOverlay {...props} />
);
