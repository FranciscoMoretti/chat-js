"use client";

import { CodeXml, Download, Heart, MessageSquare } from "lucide-react";
import React, { useState } from "react";
import { InternalLink } from "@/components/internal-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { ImageModal } from "@/chatjs/plugins/image-viewer/image-modal";
import { FILES_PATH } from "@/lib/file-url";
import type { GalleryImage, galleryPreview } from "./gallery-types";

const unsafeFilename = /[^a-z0-9]+/giu;

export const GalleryViewer = ({
  asset,
  image: { url, extension },
  onClose,
  onFavorite,
  pending,
}: {
  readonly asset: GalleryImage;
  readonly image: ReturnType<typeof galleryPreview>;
  readonly onClose: () => void;
  readonly onFavorite: () => void;
  readonly pending: boolean;
}): React.JSX.Element => {
  const [showSource, setShowSource] = useState(false);
  const markup = asset.source.kind === "svg" ? asset.source.markup : undefined;
  const filename = `${asset.name.toLowerCase().replaceAll(unsafeFilename, "-").slice(0, 72)}.${extension}`;
  const downloadUrl = url.startsWith(`${FILES_PATH}/`)
    ? `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(filename)}`
    : url;
  return (
    <ImageModal
      isOpen
      imageName={asset.name}
      imageUrl={url}
      onClose={onClose}
      showActions={false}
      panel={{
        description: extension.toUpperCase(),
        ...(showSource &&
          markup !== undefined && {
            content: (
              <pre
                aria-label="SVG source"
                className="max-h-[55dvh] w-full overflow-auto p-4 text-xs"
              >
                <code>{markup}</code>
              </pre>
            ),
          }),
        actions: (
          <>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={asset.favorite ? "Remove favorite" : "Favorite image"}
              aria-pressed={asset.favorite}
              disabled={pending}
              className="mr-auto"
              onClick={onFavorite}
            >
              <Heart fill={asset.favorite ? "currentColor" : "none"} />
            </Button>
            <InternalLink
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href={`/chat/${asset.branchId}`}
              onNavigate={onClose}
            >
              <MessageSquare /> Source chat
            </InternalLink>
            {markup !== undefined && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowSource(!showSource);
                }}
              >
                <CodeXml /> {showSource ? "View image" : "View source"}
              </Button>
            )}
            <a
              className={buttonVariants({ size: "sm" })}
              href={downloadUrl}
              download={filename}
            >
              <Download /> Download {extension.toUpperCase()}
            </a>
          </>
        ),
      }}
    />
  );
};
