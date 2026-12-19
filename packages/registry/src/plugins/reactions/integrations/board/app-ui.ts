"use client";

import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { BoardMessageActions } from "@/components/board-slots";
import { Reactions } from "./reactions";

export const appUi = definePlugin({
  id: "reactions",
  slots: [slot(BoardMessageActions, Reactions)],
});
