"use client";

import type { ComponentProps, MouseEventHandler } from "react";
import { previewSlot } from "./preview-ui-library";
import { Button as BaseButton } from "./ui/base/button";
import { Button as RadixButton } from "./ui/radix/button";
import { Button as SdkButton } from "./ui/ui-sdk/button";

export { buttonVariants } from "./ui/base/button";
export const Button = previewSlot<
  Omit<ComponentProps<typeof RadixButton>, "asChild" | "onClick"> & {
    readonly onClick?: MouseEventHandler<HTMLElement>;
  }
>(BaseButton, RadixButton, SdkButton);
