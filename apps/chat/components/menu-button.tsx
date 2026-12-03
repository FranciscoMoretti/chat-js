"use client";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const MenuButton = ({
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> &
  Pick<ComponentProps<"button">, "children">) => (
  <DropdownMenuTrigger render={<Button {...props} />}>
    {children}
  </DropdownMenuTrigger>
);
