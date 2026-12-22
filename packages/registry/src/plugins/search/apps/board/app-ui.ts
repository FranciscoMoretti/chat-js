"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ThreadSearch } from "@/integrations/board/slots";
import { BoardSearch } from "./board-search";

export default definePlugin({
  id: "search",
  slots: [slot(ThreadSearch, BoardSearch)],
});
