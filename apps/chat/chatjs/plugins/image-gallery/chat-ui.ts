"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { SidebarHeaderItems } from "@/components/chat-slots";
import { GalleryLink } from "./gallery-link";

export const chatUi = definePlugin({
  id: "image-gallery",
  slots: [slot(SidebarHeaderItems, GalleryLink)],
});
