"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { AgentReplyActions } from "@/components/board-slots";
import { FeedbackActions } from "./feedback-actions";

export const appUi = definePlugin({
  id: "feedback",
  slots: [slot(AgentReplyActions, FeedbackActions)],
});
