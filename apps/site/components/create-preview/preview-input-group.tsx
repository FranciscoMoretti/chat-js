"use client";

import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import * as base from "./ui/base/input-group";
import * as radix from "./ui/radix/input-group";

export const InputGroup = previewPrimitive(base.InputGroup, radix.InputGroup);
export const InputGroupAddon = previewPrimitive(
  base.InputGroupAddon,
  radix.InputGroupAddon
);
export const InputGroupButton = previewPrimitive<
  Omit<ComponentProps<typeof radix.InputGroupButton>, "asChild">
>(base.InputGroupButton, radix.InputGroupButton);
export const InputGroupInput = previewPrimitive(
  base.InputGroupInput,
  radix.InputGroupInput
);
export const InputGroupTextarea = previewPrimitive(
  base.InputGroupTextarea,
  radix.InputGroupTextarea
);
export const InputGroupText = previewPrimitive(
  base.InputGroupText,
  radix.InputGroupText
);
