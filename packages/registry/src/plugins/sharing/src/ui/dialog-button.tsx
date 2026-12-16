"use client";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";

export const DialogButton = ({
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> &
  Pick<ComponentProps<"button">, "children">) => (
  <DialogTrigger render={<Button {...props} />}>{children}</DialogTrigger>
);
