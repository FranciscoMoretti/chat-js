"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { AgentReplyActions } from "@/integrations/board/slots";
import { FeedbackActions } from "./feedback-actions";

export const appUi = definePlugin({
  id: "feedback",
  slots: [slot(AgentReplyActions, FeedbackActions)],
});
