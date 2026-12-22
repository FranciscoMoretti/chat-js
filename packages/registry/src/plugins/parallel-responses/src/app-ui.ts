"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { MessageResponses } from "@/integrations/chat/slots";
import { ParallelResponses } from "./responses";

export default definePlugin({
  id: "parallel-responses",
  slots: [slot(MessageResponses, ParallelResponses)],
});
