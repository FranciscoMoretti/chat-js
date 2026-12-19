"use client";
import React from "react";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";

import type { SearchSurfaceProps } from "@/chatjs/plugins/search/search-surface-props";

export const SearchSurface = ({
  open,
  onOpenChange,
  trigger,
  children,
}: SearchSurfaceProps): React.JSX.Element => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    {children}
  </Dialog>
);
