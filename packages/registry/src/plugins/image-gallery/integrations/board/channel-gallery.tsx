"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Download, Image, MessageSquare } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileViewerActions } from "@/components/file-viewer-actions";
import { GalleryTile } from "@/chatjs/plugins/image-gallery/gallery-tile";
import { channelImages } from "./channel-images";
import type { ChannelProps } from "./channel-images";

const GalleryDialog = (props: ChannelProps & { close: () => void }) => {
  const { channel, queryRoot, attachmentUrl, onOpen, close } = props;
  const gallery = useInfiniteQuery({
    queryKey: [...queryRoot, "image-gallery", channel],
    gcTime: 0,
    initialPageParam: null,
    queryFn: async ({
      signal,
      pageParam,
    }: {
      signal: AbortSignal;
      pageParam: string | null;
    }) => await channelImages(props, signal, pageParam ?? undefined),
    getNextPageParam: (page) => page.older,
  });
  const images = gallery.isError
    ? []
    : [
        ...new Map(
          gallery.data?.pages.flatMap((page) =>
            page.images.map((entry) => [entry.file.id, entry] as const)
          )
        ).values(),
      ];
  return (
    <DialogContent className="flex max-h-[85dvh] flex-col gap-4 sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>Channel images</DialogTitle>
        <DialogDescription>
          Images shared in #{channel.split("/").at(-1)} and its threads
        </DialogDescription>
      </DialogHeader>
      {gallery.isPending && <output>Loading images…</output>}
      {gallery.isError && (
        <div role="alert">
          Could not load images.{" "}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void gallery.refetch();
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {gallery.isSuccess && images.length === 0 && (
        <p className="text-muted-foreground py-6 text-center">
          {gallery.hasNextPage
            ? "No images in these threads."
            : "No images in this channel yet."}
        </p>
      )}
      <div className="grid min-h-0 grid-cols-2 gap-4 overflow-y-auto sm:grid-cols-3 md:grid-cols-4">
        {images.map(({ file, root }) => {
          const url = attachmentUrl(file.id);
          return (
            <div key={file.id} className="image-library-tile">
              <GalleryTile
                url={url}
                name={file.name}
                extension={file.type.slice(6)}
              >
                <FileViewerActions
                  file={{ name: file.name, url, mediaType: file.type }}
                  renderTrigger={(show) => (
                    <button
                      type="button"
                      className="focus-visible:ring-ring absolute inset-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-inset"
                      aria-label={`Preview ${file.name}`}
                      onClick={show}
                    />
                  )}
                />
              </GalleryTile>
              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Open thread for ${file.name}`}
                  onClick={() => {
                    close();
                    onOpen(root);
                  }}
                >
                  <MessageSquare />
                  Thread
                </Button>
                <a
                  href={url}
                  download={file.name}
                  aria-label={`Download ${file.name}`}
                  className="hover:bg-muted inline-flex size-8 items-center justify-center rounded-md"
                >
                  <Download className="size-4" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
      {gallery.isSuccess && gallery.hasNextPage && (
        <Button
          variant="outline"
          disabled={gallery.isFetching}
          onClick={() => {
            void gallery.fetchNextPage();
          }}
        >
          Load earlier threads
        </Button>
      )}
    </DialogContent>
  );
};

export const ChannelGallery = (props: ChannelProps) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Channel images"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Image />
        <span className="hidden sm:inline">Images</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <GalleryDialog
            {...props}
            close={() => {
              setOpen(false);
            }}
          />
        )}
      </Dialog>
    </>
  );
};
