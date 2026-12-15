"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ThreadSearch } from "@/components/board-slots";
import { BoardSearch } from "./board-search";

export const appUi = definePlugin({
  id: "board-search",
  slots: [slot(ThreadSearch, BoardSearch)],
});
