"use client";

import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import { Toggle as BaseToggle } from "./ui/base/toggle";
import { Toggle as RadixToggle } from "./ui/radix/toggle";
import { Toggle as SdkToggle } from "./ui/ui-sdk/toggle";

export const Toggle = previewPrimitive<
  Omit<ComponentProps<typeof RadixToggle>, "asChild" | "value">
>(BaseToggle, RadixToggle, SdkToggle);
