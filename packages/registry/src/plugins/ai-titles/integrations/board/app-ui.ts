"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { BoardThreadTitle } from "@/components/board-slots";
import { ThreadTitle } from "./thread-title";

export const appUi = definePlugin({
  id: "ai-titles",
  slots: [slot(BoardThreadTitle, ThreadTitle)],
});
