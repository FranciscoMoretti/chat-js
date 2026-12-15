"use client";

import { ImageOffIcon, XIcon } from "lucide-react";
import Image from "next/image";
import React from "react";
import type { JSX as ReactJSX } from "react";

import { ImageActions } from "@/chatjs/integrations/artifacts/image-actions";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

import { useImageLoadError } from "@/hooks/use-image-load-error";

interface ImageModalProps {
  readonly imageName?: string;
  readonly imageUrl: string;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly showActions?: boolean;
  readonly panel?: {
    readonly actions: React.ReactNode;
    readonly content?: React.ReactNode;
    readonly description: string;
  };
}

const ImageModal = ({
  isOpen,
  onClose,
  imageUrl,
  imageName,
  showActions = true,
  panel,
}: ImageModalProps): ReactJSX.Element => {
  const { handleImageError, imageUnavailable } = useImageLoadError(imageUrl);

  const image =
    imageUrl === "" ? null : (
      <Image
        alt={imageName ?? "Expanded image"}
        loading="eager"
        unoptimized
        className={
          panel
            ? "h-auto max-h-[55dvh] w-auto max-w-full object-contain"
            : "h-auto max-h-[90vh] w-auto max-w-[90vw] object-contain"
        }
        // Both variants retain the intrinsic aspect ratio when dimensions are unknown.
        height={0}
        width={0}
        onError={handleImageError}
        src={imageUrl}
      />
    );

  const preview = imageUnavailable ? (
    <output className="flex flex-col items-center gap-3">
      <ImageOffIcon className="size-10" />
      <span>Image unavailable</span>
    </output>
  ) : (
    image
  );

  if (panel !== undefined) {
    return (
      <Dialog onOpenChange={onClose} open={isOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <header className="space-y-0.5 border-b py-3 pr-12 pl-4">
            <DialogTitle>{imageName ?? "Image preview"}</DialogTitle>
            <DialogDescription>{panel.description}</DialogDescription>
          </header>
          <div className="bg-muted grid min-h-40 place-items-center px-2 py-4">
            {panel.content ?? preview}
          </div>
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t p-3">
            {panel.actions}
          </footer>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog onOpenChange={onClose} open={isOpen}>
      <DialogContent
        className="bg-background/50 h-screen w-screen max-w-none rounded-none border-none p-0 backdrop-blur-sm sm:max-w-none"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">
          {imageName ?? "Image Preview"}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {imageName ?? "Image preview"}
        </DialogDescription>
        <DialogClose className="absolute top-4 left-4 z-10 rounded-lg bg-white/10 p-2 text-white hover:bg-white/20">
          <XIcon size={20} />
          <span className="sr-only">Close</span>
        </DialogClose>
        <button
          className="group flex h-full w-full cursor-pointer items-center justify-center text-white"
          onClick={(event: {
            readonly target: object;
            readonly currentTarget: object;
          }) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
          type="button"
        >
          {preview}
        </button>
        {showActions && !imageUnavailable && (
          <ImageActions
            className="absolute top-4 right-4"
            imageUrl={imageUrl}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
export { ImageModal };
