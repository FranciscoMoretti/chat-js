"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ChatActions, ChatHeaderActions } from "@/integrations/chat/slots";
import { SharingActions, SharingHeaderActions } from "./ui/chat-contributions";

export const appUi = definePlugin({
  id: "sharing",
  slots: [
    slot(ChatActions, SharingActions),
    slot(ChatHeaderActions, SharingHeaderActions),
  ],
});
