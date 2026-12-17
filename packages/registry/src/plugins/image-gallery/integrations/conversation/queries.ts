import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { ImageArtifact } from "@/chatjs/integrations/artifacts/images";
import { db } from "@/lib/db/client";
import { eveChat, eveConversation, eveFileReference } from "@/lib/db/schema";
import { imageGalleryEntry as entries } from "./image-gallery-schema";
import type { GalleryFormat, GalleryOrder } from "./gallery-types";

export const saveImages = async (
  ownerId: string,
  branchId: string,
  callId: string,
  images: readonly ImageArtifact[]
) => {
  await db.transaction(async (tx) => {
    const [branch] = await tx
      .select({ id: eveConversation.id })
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.id, branchId),
          eq(eveConversation.ownerId, ownerId),
          eq(eveConversation.state, "bound")
        )
      )
      .for("share");
    if (branch === undefined) {
      return;
    }
    const keys = images.flatMap((image) =>
      image.source.kind === "file" ? [image.source.key] : []
    );
    const files =
      keys.length === 0
        ? []
        : await tx
            .select({ key: eveFileReference.key })
            .from(eveFileReference)
            .where(
              and(
                eq(eveFileReference.branchId, branchId),
                inArray(eveFileReference.key, keys)
              )
            );
    const available = new Set(files.map(({ key }) => key));
    const rows = images.flatMap(({ id, name, source }) =>
      source.kind === "svg" || available.has(source.key)
        ? [{ branchId, callId, artifactId: id, name, source }]
        : []
    );
    if (rows.length > 0) {
      await tx
        .insert(entries)
        .values(rows)
        .onConflictDoNothing({
          target: [entries.branchId, entries.callId, entries.artifactId],
        });
    }
  });
};

const PAGE_SIZE = 24;
const isSvg = sql`(${entries.source}->>'kind' = 'svg')`;
export const listImages = async (
  ownerId: string,
  options: {
    cursor?: number;
    order: GalleryOrder;
    format: GalleryFormat;
    favorites: boolean;
  }
) => {
  const { cursor, order, favorites, format } = options;
  const oldest = order === "oldest";
  const formatPredicate = format === "svg" ? isSvg : undefined;
  const rasterPredicate = format === "raster" ? sql`not ${isSvg}` : undefined;
  const rows = await db
    .select({
      id: entries.id,
      name: entries.name,
      source: entries.source,
      favorite: entries.favorite,
      createdAt: entries.createdAt,
      branchId: entries.branchId,
      chatId: eveConversation.chatId,
      chatTitle: eveChat.title,
    })
    .from(entries)
    .innerJoin(eveConversation, eq(entries.branchId, eveConversation.id))
    .innerJoin(eveChat, eq(eveChat.id, eveConversation.chatId))
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.state, "bound"),
        favorites ? eq(entries.favorite, true) : undefined,
        formatPredicate,
        rasterPredicate,
        cursor === undefined
          ? undefined
          : (oldest ? gt : lt)(entries.id, cursor)
      )
    )
    .orderBy((oldest ? asc : desc)(entries.id))
    .limit(PAGE_SIZE + 1);
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items,
    next: rows.length > PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
};
