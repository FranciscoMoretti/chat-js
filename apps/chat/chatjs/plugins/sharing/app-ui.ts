"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ChatActions, ChatHeaderActions } from "@/integrations/chat/slots";
import { SharingActions, SharingHeaderActions } from "./ui/chat-contributions";

export default definePlugin({
  id: "sharing",
  slots: [
    slot(ChatActions, SharingActions),
    slot(ChatHeaderActions, SharingHeaderActions),
  ],
});
