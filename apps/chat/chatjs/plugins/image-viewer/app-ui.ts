"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/integrations/files/slots";
import { ImageViewerAction } from "./viewer-action";

export const appUi = definePlugin({
  id: "image-viewer",
  slots: [slot(FileViewerActions, ImageViewerAction)],
});
