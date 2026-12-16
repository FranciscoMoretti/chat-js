import type { ImageArtifact } from "@/chatjs/integrations/artifacts/images";
import { createFileUrl } from "@/lib/file-url";

export interface GalleryImage {
  readonly id: number;
  readonly name: string;
  readonly source: ImageArtifact["source"];
  readonly favorite: boolean;
  readonly createdAt: string;
  readonly branchId: string;
  readonly chatId: string;
  readonly chatTitle: string;
}

export type GalleryOrder = "newest" | "oldest";
export type GalleryFormat = "all" | "svg" | "raster";
export type GalleryGroup = "date" | "conversation";

export interface GalleryFilter {
  readonly order: GalleryOrder;
  readonly format: GalleryFormat;
  readonly group: GalleryGroup;
  readonly favorites: boolean;
}

const extensions = {
  "image/avif": "avif",
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export const galleryPreview = (
  source: GalleryImage["source"],
  fileUrl: (key: string) => string = createFileUrl
) =>
  source.kind === "svg"
    ? {
        url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source.markup)}`,
        extension: "svg",
      }
    : {
        url: fileUrl(source.key),
        extension: extensions[source.mediaType],
      };
