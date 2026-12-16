"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/components/file-viewer-actions";
import { ImageViewerAction } from "./viewer-action";

export const appUi = definePlugin({
  id: "image-viewer",
  slots: [slot(FileViewerActions, ImageViewerAction)],
});
