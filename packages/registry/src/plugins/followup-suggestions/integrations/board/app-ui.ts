"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { AgentReplyActions } from "@/integrations/board/slots";
import { BoardSuggestions } from "./board-suggestions";

export const appUi = definePlugin({
  id: "followup-suggestions",
  slots: [slot(AgentReplyActions, BoardSuggestions)],
});
