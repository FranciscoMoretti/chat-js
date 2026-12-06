"use client";

import type { ComponentProps } from "react";
import { previewPrimitive } from "./preview-ui-library";
import * as baseAvatar from "./ui/base/avatar";
import { Badge as BaseBadge } from "./ui/base/badge";
import { Input as BaseInput } from "./ui/base/input";
import * as radixAvatar from "./ui/radix/avatar";
import { Badge as RadixBadge } from "./ui/radix/badge";
import { Input as RadixInput } from "./ui/radix/input";
import * as sdkAvatar from "./ui/ui-sdk/avatar";
import { Badge as SdkBadge } from "./ui/ui-sdk/badge";
import { Input as SdkInput } from "./ui/ui-sdk/input";

export const Avatar = previewPrimitive<
  Pick<
    ComponentProps<typeof radixAvatar.Avatar>,
    "size" | "children" | "className" | "style" | "aria-hidden"
  >
>(baseAvatar.Avatar, radixAvatar.Avatar, sdkAvatar.Avatar);
export const AvatarImage = previewPrimitive<
  Pick<ComponentProps<"img">, "src" | "alt" | "referrerPolicy" | "className">
>(baseAvatar.AvatarImage, radixAvatar.AvatarImage, sdkAvatar.AvatarImage);
export const AvatarFallback = previewPrimitive<
  Pick<ComponentProps<"span">, "children" | "className" | "style">
>(
  baseAvatar.AvatarFallback,
  radixAvatar.AvatarFallback,
  sdkAvatar.AvatarFallback
);
export const Badge = previewPrimitive<
  Omit<ComponentProps<typeof RadixBadge>, "asChild">
>(BaseBadge, RadixBadge, SdkBadge);
export const Input = previewPrimitive<
  ComponentProps<"input"> & {
    readonly value?: string;
    readonly defaultValue?: string;
  }
>(BaseInput, RadixInput, SdkInput);
