"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { SidebarActions } from "@/integrations/chat/slots";
import { SearchChats } from "./search-chats";

export const appUi = definePlugin({
  id: "search",
  slots: [slot(SidebarActions, SearchChats)],
});
