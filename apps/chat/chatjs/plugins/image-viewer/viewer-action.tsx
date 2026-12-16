"use client";

import { ExpandIcon } from "lucide-react";
import type { FileViewerProps } from "@/components/file-viewer-actions";
import { ViewerAction } from "@/chatjs/ui/viewer-action";
import { ImageModal } from "./image-modal";

export const ImageViewerAction = ({ file, ...trigger }: FileViewerProps) => {
  if (!file.mediaType.startsWith("image/")) {
    return null;
  }
  return (
    <ViewerAction
      {...trigger}
      label="Open image"
      icon={<ExpandIcon size={16} />}
      className="bg-black/50 text-white hover:bg-black/70 hover:text-white"
    >
      {(close) => (
        <ImageModal
          imageName={file.name}
          imageUrl={file.url}
          isOpen
          onClose={close}
        />
      )}
    </ViewerAction>
  );
};
