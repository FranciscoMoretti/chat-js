"use client";

import type { SidebarActions as Target } from "@/integrations/chat/slots";
import { Folders } from "lucide-react";
import type { ComponentProps } from "react";

export const SidebarActions = ({
  render,
  ownerId,
}: ComponentProps<typeof Target>) =>
  ownerId !== undefined && ownerId !== ""
    ? render({ icon: Folders, href: "/gallery", label: "Library" })
    : null;
