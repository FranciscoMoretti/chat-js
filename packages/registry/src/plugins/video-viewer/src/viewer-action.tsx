"use client";

import { ExpandIcon } from "lucide-react";
import type { FileViewerProps } from "@/components/file-viewer-actions";
import { ArtifactDownloadAction } from "@/chatjs/integrations/artifacts/artifact-download-action";
import { VideoPlayer } from "@/chatjs/integrations/artifacts/video-player";
import { ViewerAction } from "@/chatjs/ui/viewer-action";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export const VideoViewerAction = ({ file, ...trigger }: FileViewerProps) => {
  if (!file.mediaType.startsWith("video/")) {
    return null;
  }
  return (
    <ViewerAction
      {...trigger}
      label="Open video"
      icon={<ExpandIcon size={16} />}
    >
      {(close) => (
        <Dialog open onOpenChange={close}>
          <DialogContent className="w-[calc(100%-2rem)] max-w-5xl sm:max-w-5xl">
            <DialogTitle className="pe-8">Video preview</DialogTitle>
            <DialogDescription className="line-clamp-2">
              {file.name}
            </DialogDescription>
            <VideoPlayer
              src={file.url}
              name={file.name}
              className="rounded-md"
            />
            <div className="flex justify-end">
              <ArtifactDownloadAction artifact={file} label="Download video" />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </ViewerAction>
  );
};
