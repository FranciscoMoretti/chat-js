"use client";

import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import * as baseAvatar from "./ui/base/avatar";
import { Badge as BaseBadge } from "./ui/base/badge";
import { Input as BaseInput } from "./ui/base/input";
import * as radixAvatar from "./ui/radix/avatar";
import { Badge as RadixBadge } from "./ui/radix/badge";
import { Input as RadixInput } from "./ui/radix/input";

export const Avatar = previewPrimitive<
  Pick<
    ComponentProps<typeof radixAvatar.Avatar>,
    "size" | "children" | "className" | "style" | "aria-hidden"
  >
>(baseAvatar.Avatar, radixAvatar.Avatar);
export const AvatarImage = previewPrimitive<
  Pick<ComponentProps<"img">, "src" | "alt" | "referrerPolicy" | "className">
>(baseAvatar.AvatarImage, radixAvatar.AvatarImage);
export const AvatarFallback = previewPrimitive<
  Pick<ComponentProps<"span">, "children" | "className" | "style">
>(baseAvatar.AvatarFallback, radixAvatar.AvatarFallback);
export const Badge = previewPrimitive<
  Omit<ComponentProps<typeof RadixBadge>, "asChild">
>(BaseBadge, RadixBadge);
export const Input = previewPrimitive(BaseInput, RadixInput);
