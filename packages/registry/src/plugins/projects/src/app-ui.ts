"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import {
  SidebarSections,
  ChatActions,
  ChatBreadcrumbs,
} from "@/integrations/chat/slots";
import {
  ProjectsSidebar,
  ProjectChatActions,
  ProjectBreadcrumb,
} from "./ui/chat-contributions";

export const appUi = definePlugin({
  id: "projects",
  slots: [
    slot(SidebarSections, ProjectsSidebar),
    slot(ChatActions, ProjectChatActions),
    slot(ChatBreadcrumbs, ProjectBreadcrumb),
  ],
});
