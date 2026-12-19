"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { SidebarActions } from "@/integrations/chat/slots";
import { Folders } from "lucide-react";

export const appUi = definePlugin({
  id: "image-gallery",
  slots: [
    slot(SidebarActions, ({ render, ownerId }) =>
      ownerId !== undefined && ownerId !== ""
        ? render({ icon: Folders, href: "/gallery", label: "Library" })
        : null
    ),
  ],
});
