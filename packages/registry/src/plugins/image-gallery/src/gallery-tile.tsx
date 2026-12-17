"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import "./gallery-tile.css";

export const GalleryTile = ({
  name,
  url,
  extension,
  children,
}: {
  readonly name: string;
  readonly url: string;
  readonly extension: string;
  readonly children?: ReactNode;
}) => (
  <>
    <span className="image-library-art" data-vector={extension === "svg"}>
      <Image
        src={url}
        alt=""
        unoptimized
        fill
        sizes="(max-width: 650px) 50vw, 25vw"
      />
      {children}
    </span>
    <span className="image-library-caption">
      <span>{name}</span>
      <span className="text-muted-foreground uppercase">{extension}</span>
    </span>
  </>
);
