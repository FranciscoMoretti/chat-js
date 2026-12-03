"use client";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { DrawerClose } from "@/components/ui/drawer";

export const DrawerCloseButton = ({
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> &
  Pick<ComponentProps<"button">, "children">) => (
  <DrawerClose render={<Button {...props} />}>{children}</DrawerClose>
);
