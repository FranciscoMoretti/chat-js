"use client";

import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import { Button as BaseButton } from "./ui/base/button";
import { Button as RadixButton } from "./ui/radix/button";

export { buttonVariants } from "./ui/base/button";
export const Button = previewPrimitive<
  Omit<ComponentProps<typeof RadixButton>, "asChild">
>(BaseButton, RadixButton);
