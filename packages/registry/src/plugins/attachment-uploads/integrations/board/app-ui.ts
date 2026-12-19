"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { BoardAttachmentControls } from "@/integrations/board/slots";
import { AttachFiles } from "./attach-files";

export const appUi = definePlugin({
  id: "attachment-uploads",
  slots: [slot(BoardAttachmentControls, AttachFiles)],
});
