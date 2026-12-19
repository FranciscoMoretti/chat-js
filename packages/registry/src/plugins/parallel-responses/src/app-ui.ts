"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { MessageResponses } from "@/integrations/chat/slots";
import { ParallelResponses } from "./responses";

export const appUi = definePlugin({
  id: "parallel-responses",
  slots: [slot(MessageResponses, ParallelResponses)],
});
