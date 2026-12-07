"use client";

import type { ComponentProps, MouseEventHandler } from "react";
import { previewPrimitive } from "./preview-ui-library";
import * as base from "./ui/base/input-group";
import * as radix from "./ui/radix/input-group";
import * as sdk from "./ui/ui-sdk/input-group";

export const InputGroup = previewPrimitive(
  base.InputGroup,
  radix.InputGroup,
  sdk.InputGroup
);
export const InputGroupAddon = previewPrimitive(
  base.InputGroupAddon,
  radix.InputGroupAddon,
  sdk.InputGroupAddon
);
export const InputGroupButton = previewPrimitive<
  Omit<ComponentProps<typeof radix.InputGroupButton>, "asChild" | "onClick"> & {
    readonly onClick?: MouseEventHandler<HTMLElement>;
  }
>(base.InputGroupButton, radix.InputGroupButton, sdk.InputGroupButton);
export const InputGroupInput = previewPrimitive<
  ComponentProps<"input"> & {
    readonly value?: string;
    readonly defaultValue?: string;
  }
>(base.InputGroupInput, radix.InputGroupInput, sdk.InputGroupInput);
export const InputGroupTextarea = previewPrimitive(
  base.InputGroupTextarea,
  radix.InputGroupTextarea,
  sdk.InputGroupTextarea
);
export const InputGroupText = previewPrimitive(
  base.InputGroupText,
  radix.InputGroupText,
  sdk.InputGroupText
);
