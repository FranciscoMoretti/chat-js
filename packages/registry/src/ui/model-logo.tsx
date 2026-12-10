"use client";

import Image from "next/image";
import React from "react";

import type { JSX as ReactJSX } from "react";

import { cn } from "@/lib/utils";

export const ModelLogo = ({
  provider,
  className,
}: {
  readonly provider: string;
  readonly className?: string;
}): ReactJSX.Element | null => {
  if (!provider) {
    return null;
  }

  return (
    <Image
      alt={`${provider} logo`}
      className={cn("size-4 brightness-0 dark:invert", className)}
      height={16}
      src={`https://models.dev/logos/${provider}.svg`}
      width={16}
    />
  );
};
