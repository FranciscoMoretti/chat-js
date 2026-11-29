"use client";

import { Activity, useState } from "react";
import { Gallery } from "../../../chat/chatjs/plugins/image-gallery/gallery";
import type {
  GalleryFilter,
  GalleryImage,
} from "../../../chat/chatjs/plugins/image-gallery/gallery-types";
import { ChatWorkspaceContent } from "../../../chat/components/chat/chat-workspace";
import { sampleConversation } from "./preview-data";

const landscape = (sky: string, sun: string, ridge: string, valley: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 340">
    <rect width="480" height="340" fill="${sky}"/>
    <circle cx="327" cy="113" r="58" fill="${sun}"/>
    <path d="M0 228 121 107l56 56 69-79 164 165 70-48v139H0Z" fill="${ridge}"/>
    <path d="M0 221q120-16 236 51t244-47v115H0Z" fill="${valley}"/>
  </svg>`;

const samples: readonly GalleryImage[] = [
  {
    id: 4,
    name: "Alpine sunrise",
    source: {
      kind: "svg",
      markup: landscape("#f7d6ad", "#fff1c9", "#c3695c", "#5f424a"),
    },
    favorite: true,
    createdAt: "2026-11-20T12:00:00Z",
    branchId: sampleConversation.id,
    chatId: sampleConversation.id,
    chatTitle: sampleConversation.title,
  },
  {
    id: 3,
    name: "Flowers in the breeze",
    source: {
      kind: "file",
      key: "flowers.jpg",
      mediaType: "image/jpeg",
    },
    favorite: false,
    createdAt: "2026-11-20T11:00:00Z",
    branchId: "preview-tools",
    chatId: "preview-tools",
    chatTitle: "Researching an app",
  },
  {
    id: 2,
    name: "Blue hour",
    source: {
      kind: "svg",
      markup: landscape("#c4c9ed", "#f5e8ba", "#6a70a1", "#383855"),
    },
    favorite: false,
    createdAt: "2026-11-19T14:00:00Z",
    branchId: sampleConversation.id,
    chatId: sampleConversation.id,
    chatTitle: sampleConversation.title,
  },
  {
    id: 1,
    name: "Highland mist",
    source: {
      kind: "svg",
      markup: landscape("#d3d7c0", "#fff2c3", "#759482", "#385f56"),
    },
    favorite: false,
    createdAt: "2026-11-19T13:00:00Z",
    branchId: sampleConversation.id,
    chatId: sampleConversation.id,
    chatTitle: sampleConversation.title,
  },
];

// The sample still comes from the same CC0 clip as the video tool example.
const sampleFileUrl = (key: string) => `/create/samples/${key}`;

const PreviewGalleryContent = () => {
  const [images, setImages] = useState(samples);
  const [filter, setFilter] = useState<GalleryFilter>({
    format: "all",
    order: "newest",
    group: "date",
    favorites: false,
  });
  const visible = images.filter(
    (image) =>
      (!filter.favorites || image.favorite) &&
      (filter.format === "all" ||
        (filter.format === "svg"
          ? image.source.kind === "svg"
          : image.source.kind === "file"))
  );
  return (
    <Gallery
      {...filter}
      items={filter.order === "oldest" ? visible.toReversed() : visible}
      fileUrl={sampleFileUrl}
      onFilterChange={setFilter}
      favoriteAction={(id, favorite) => {
        setImages((current) =>
          current.map((image) =>
            image.id === id ? { ...image, favorite } : image
          )
        );
      }}
    />
  );
};

export const PreviewImageGallery = ({
  enabled,
  active,
}: {
  readonly enabled: boolean;
  readonly active: boolean;
}) =>
  enabled && (
    <Activity mode={active ? "visible" : "hidden"}>
      <ChatWorkspaceContent className="min-w-0 overflow-y-auto">
        <PreviewGalleryContent />
      </ChatWorkspaceContent>
    </Activity>
  );
