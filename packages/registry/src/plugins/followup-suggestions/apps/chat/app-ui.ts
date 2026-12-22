"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ChatSuggestions } from "@/integrations/chat/slots";
import { FollowupSuggestions } from "./suggestions";

export default definePlugin({
  id: "followup-suggestions",
  slots: [slot(ChatSuggestions, FollowupSuggestions)],
});
