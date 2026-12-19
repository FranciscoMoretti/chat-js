"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/integrations/files/slots";
import { VideoViewerAction } from "./viewer-action";

export const appUi = definePlugin({
  id: "video-viewer",
  slots: [slot(FileViewerActions, VideoViewerAction)],
});
