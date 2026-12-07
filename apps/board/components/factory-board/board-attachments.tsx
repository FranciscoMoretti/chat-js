"use client";

import Image from "next/image";
import { ArtifactViewerActions } from "@/components/artifact-actions";
import { useEffect, useState } from "react";
import { Download, FileText, Video, X } from "@/components/app-icons";
import { AttachmentCardView } from "@/components/shared/attachment-card-view";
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

export const isBoardImage = (type: string) => imageTypes.test(type);
export const isBoardVideo = (type: string) => videoTypes.test(type);

export const BoardAttachment = ({
  title,
  type,
  url,
  onRemove,
  onOpen,
  viewers = false,
}: {
  title: string;
  type: string;
  url?: string;
  onRemove?: () => void;
  onOpen?: () => void;
  viewers?: boolean;
}) => {
  const image = url !== undefined && isBoardImage(type);
  const video = url !== undefined && isBoardVideo(type);
  let media = <FileText className="size-4" />;
  if (image) {
    media = (
      <button
        type="button"
        className="grid size-full place-items-center"
        aria-label={`Preview ${title}`}
        onClick={onOpen}
        disabled={!onOpen}
      >
        <Image src={url} alt={title} width={256} height={256} unoptimized />
      </button>
    );
  } else if (video && onOpen) {
    media = (
      <button type="button" aria-label={`Preview ${title}`} onClick={onOpen}>
        <Video className="size-4" />
      </button>
    );
  }
  return (
    <div className="w-fit max-w-full">
      <AttachmentCardView
        title={title}
        mediaVariant={image ? "image" : "icon"}
        variant={image && !onRemove ? "card" : "pill"}
        primitives={primitives}
        media={media}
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
              <>
                {viewers && (
                  <ArtifactViewerActions
                    artifact={{ url, name: title, mediaType: type }}
                  />
                )}
                <a
                  className="text-muted-foreground hover:text-foreground inline-flex p-2"
                  href={url}
                  download={title}
                  aria-label={`Download ${title}`}
                >
                  <Download className="size-4" />
                </a>
              </>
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
