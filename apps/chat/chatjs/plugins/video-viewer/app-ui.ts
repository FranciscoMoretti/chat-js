"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ArtifactViewerActions } from "@/components/artifact-actions";
import { VideoViewerAction } from "./viewer-action";

export const appUi = definePlugin({
  id: "video-viewer",
  slots: [slot(ArtifactViewerActions, VideoViewerAction)],
});
