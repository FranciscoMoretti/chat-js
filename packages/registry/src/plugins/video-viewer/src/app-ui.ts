"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/components/file-viewer-actions";
import { VideoViewerAction } from "./viewer-action";

export const appUi = definePlugin({
  id: "video-viewer",
  slots: [slot(FileViewerActions, VideoViewerAction)],
});
