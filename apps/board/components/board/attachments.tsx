"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Download, FileText, Video, X } from "@/components/app-icons";
import { FileViewerActions } from "@/components/file-viewer-actions";
import { useImageLoadError } from "@/hooks/use-image-load-error";
import { AttachmentCardView } from "@/components/attachment-card-view";
import {
  Attachment,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Button } from "@/components/ui/button";

const primitives = {
  Attachment,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
};
const imageTypes = /^image\/(?:avif|gif|jpeg|png|webp)$/u;
const videoTypes = /^video\/(?:mp4|webm)$/u;

const isBoardImage = (type: string) => imageTypes.test(type);
const isBoardVideo = (type: string) => videoTypes.test(type);

export const BoardAttachment = ({
  title,
  type,
  url,
  onRemove,
}: {
  title: string;
  type: string;
  url?: string;
  onRemove?: () => void;
}) => {
  const { handleImageError, imageUnavailable } = useImageLoadError(url);
  const image = url !== undefined && isBoardImage(type) && !imageUnavailable;
  let media = <FileText className="size-4" />;
  if (image) {
    media = (
      <Image
        src={url}
        alt={title}
        width={256}
        height={256}
        onError={handleImageError}
        unoptimized
      />
    );
  } else if (isBoardVideo(type)) {
    media = <Video className="size-4" />;
  }
  return (
    <div className="w-fit max-w-full">
      <AttachmentCardView
        title={title}
        mediaVariant={image ? "image" : "icon"}
        variant={image && !onRemove ? "card" : "pill"}
        primitives={primitives}
        media={
          <>
            {media}
            {url !== undefined && url !== "" && !onRemove && (
              <FileViewerActions
                file={{ name: title, url, mediaType: type }}
                renderTrigger={(open) => (
                  <button
                    type="button"
                    className="focus-visible:ring-ring absolute inset-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-inset"
                    aria-label={`Preview ${title}`}
                    onClick={open}
                  />
                )}
              />
            )}
          </>
        }
        actions={
          onRemove ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${title}`}
              onClick={onRemove}
            >
              <X />
            </Button>
          ) : (
            url !== undefined && (
              <a
                className="text-muted-foreground hover:text-foreground inline-flex p-2"
                href={url}
                download={title}
                aria-label={`Download ${title}`}
              >
                <Download className="size-4" />
              </a>
            )
          )
        }
      />
    </div>
  );
};

export const DraftBoardAttachment = ({
  file,
  onRemove,
}: {
  file: File;
  onRemove: () => void;
}) => {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const source = isBoardImage(file.type)
      ? URL.createObjectURL(file)
      : undefined;
    // The browser only allocates the object URL for this mounted file.
    // oxlint-disable-next-line react/set-state-in-effect
    setUrl(source);
    return () => {
      if (source !== undefined) {
        URL.revokeObjectURL(source);
      }
    };
  }, [file]);
  return (
    <BoardAttachment
      title={file.name}
      type={file.type}
      url={url}
      onRemove={onRemove}
    />
  );
};
