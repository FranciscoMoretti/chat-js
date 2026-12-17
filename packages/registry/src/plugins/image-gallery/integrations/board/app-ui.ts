"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { BoardChannelActions } from "@/components/board-slots";
import { ChannelGallery } from "./channel-gallery";

export const appUi = definePlugin({
  id: "image-gallery",
  slots: [slot(BoardChannelActions, ChannelGallery)],
});
