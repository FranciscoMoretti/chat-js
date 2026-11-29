"use client";

import { Funnel, Heart, Images, LayoutGrid } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import React, { useState, useTransition } from "react";
import { toast } from "sonner";
import { InternalLink } from "@/components/internal-link";
import { Button } from "@/components/ui/button";
import { MenuButton } from "@/components/menu-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { GalleryViewer } from "./gallery-viewer";
import { galleryPreview } from "./gallery-types";
import type {
  GalleryFilter,
  GalleryGroup,
  GalleryImage,
} from "./gallery-types";
import "./gallery.css";

const month = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const galleryUrl = (
  { order, format, group, favorites }: GalleryFilter,
  cursor?: number
) => {
  const params = new URLSearchParams();
  if (order === "oldest") {
    params.set("sort", order);
  }
  if (format !== "all") {
    params.set("format", format);
  }
  if (group === "conversation") {
    params.set("group", group);
  }
  if (favorites) {
    params.set("filter", "favorites");
  }
  if (cursor !== undefined) {
    params.set("before", String(cursor));
  }
  return params.size === 0 ? "/gallery" : (`/gallery?${params}` as const);
};

const groupsFor = (items: readonly GalleryImage[], group: GalleryGroup) => {
  const groups = new Map<string, { label: string; images: GalleryImage[] }>();
  for (const item of items) {
    const label =
      group === "date"
        ? month.format(new Date(item.createdAt))
        : item.chatTitle;
    const key = group === "date" ? label : item.chatId;
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, { label, images: [item] });
    } else {
      existing.images.push(item);
    }
  }
  return groups;
};

const ImageTile = ({
  asset,
  image: { url, extension },
  onOpen,
}: {
  readonly asset: GalleryImage;
  readonly image: ReturnType<typeof galleryPreview>;
  readonly onOpen: () => void;
}): React.JSX.Element => (
  <button type="button" className="image-library-tile" onClick={onOpen}>
    <span className="image-library-art" data-vector={extension === "svg"}>
      <Image
        src={url}
        alt=""
        unoptimized
        fill
        sizes="(max-width: 650px) 50vw, 25vw"
      />
      {asset.favorite && (
        <span className="image-library-favorite" aria-label="Favorite">
          <Heart fill="currentColor" size={12} />
        </span>
      )}
    </span>
    <span className="image-library-caption">
      <span>{asset.name}</span>
      <span className="text-muted-foreground uppercase">{extension}</span>
    </span>
  </button>
);

export const Gallery = ({
  items,
  next,
  order,
  format,
  group,
  favorites,
  favoriteAction,
  onFilterChange,
  fileUrl,
}: GalleryFilter & {
  readonly items: readonly GalleryImage[];
  readonly next?: number;
  readonly favoriteAction: (
    id: number,
    favorite: boolean
  ) => Promise<void> | void;
  readonly onFilterChange?: (filter: GalleryFilter) => void;
  readonly fileUrl?: (key: string) => string;
}): React.JSX.Element => {
  const router = useRouter();
  const [wide, setWide] = useState(false);
  const [selected, setSelected] = useState<GalleryImage>();
  const [pending, startTransition] = useTransition();
  const filter = { order, format, group, favorites };
  const update = (change: Partial<GalleryFilter>) => {
    const nextFilter = { ...filter, ...change };
    if (onFilterChange) {
      onFilterChange(nextFilter);
    } else {
      router.push(galleryUrl(nextFilter));
    }
  };
  const toggleFavorite = (asset: GalleryImage) => {
    startTransition(async () => {
      try {
        await favoriteAction(asset.id, !asset.favorite);
        setSelected((current) =>
          current?.id === asset.id
            ? { ...current, favorite: !asset.favorite }
            : current
        );
      } catch {
        toast.error("Couldn’t update favorite.");
      }
    });
  };
  return (
    <section className="image-library" aria-label="Image library">
      <header className="image-library-header">
        <SidebarTrigger className="md:hidden" />
        <h1>Library</h1>
        <div className="image-library-controls">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Show favorites only"
            aria-pressed={favorites}
            onClick={() => {
              update({ favorites: !favorites });
            }}
          >
            <Heart fill={favorites ? "currentColor" : "none"} />
          </Button>
          <DropdownMenu>
            <MenuButton
              variant="ghost"
              size="icon-sm"
              aria-label="Filter and sort library"
            >
              <Funnel />
            </MenuButton>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Format</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={format}
                  onValueChange={(value: unknown) => {
                    if (
                      value === "all" ||
                      value === "svg" ||
                      value === "raster"
                    ) {
                      update({ format: value });
                    }
                  }}
                >
                  <DropdownMenuRadioItem value="all">
                    All images
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="svg">SVG</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="raster">
                    Raster images
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Group by</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={group}
                  onValueChange={(value: unknown) => {
                    if (value === "date" || value === "conversation") {
                      update({ group: value });
                    }
                  }}
                >
                  <DropdownMenuRadioItem value="date">
                    Date
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="conversation">
                    Conversation
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Sort</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={order}
                  onValueChange={(value: unknown) => {
                    if (value === "newest" || value === "oldest") {
                      update({ order: value });
                    }
                  }}
                >
                  <DropdownMenuRadioItem value="newest">
                    Newest first
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="oldest">
                    Oldest first
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={wide ? "Use smaller tiles" : "Use larger tiles"}
            aria-pressed={wide}
            onClick={() => {
              setWide(!wide);
            }}
          >
            <LayoutGrid />
          </Button>
        </div>
      </header>
      <div className="image-library-content" data-wide={wide}>
        {items.length === 0 && (
          <div className="image-library-empty">
            <Images className="text-muted-foreground size-5" />
            {favorites || format !== "all" ? (
              <p>No images match these filters.</p>
            ) : (
              <>
                <p>Your library is empty.</p>
                <InternalLink href="/" className="underline">
                  Create an image
                </InternalLink>
              </>
            )}
          </div>
        )}
        {[...groupsFor(items, group)].map(([key, { label, images }]) => (
          <section key={key}>
            <h2>{label}</h2>
            <div className="image-library-grid">
              {images.map((asset) => (
                <ImageTile
                  key={asset.id}
                  asset={asset}
                  image={galleryPreview(asset.source, fileUrl)}
                  onOpen={() => {
                    setSelected(asset);
                  }}
                />
              ))}
            </div>
          </section>
        ))}
        {next !== undefined && (
          <InternalLink
            className="text-sm underline"
            href={galleryUrl(filter, next)}
          >
            More images
          </InternalLink>
        )}
      </div>
      {selected !== undefined && (
        <GalleryViewer
          key={selected.id}
          asset={selected}
          image={galleryPreview(selected.source, fileUrl)}
          pending={pending}
          onClose={() => {
            setSelected(undefined);
          }}
          onFavorite={() => {
            toggleFavorite(selected);
          }}
        />
      )}
    </section>
  );
};
