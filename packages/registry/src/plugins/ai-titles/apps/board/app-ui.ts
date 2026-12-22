"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { BoardThreadTitle } from "@/integrations/board/slots";
import { ThreadTitle } from "./thread-title";

export default definePlugin({
  id: "ai-titles",
  slots: [slot(BoardThreadTitle, ThreadTitle)],
});
