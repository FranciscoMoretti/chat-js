"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ChatSuggestions } from "@/components/chat-slots";
import { FollowupSuggestions } from "./suggestions";

export const appUi = definePlugin({
  id: "followup-suggestions",
  slots: [slot(ChatSuggestions, FollowupSuggestions)],
});
