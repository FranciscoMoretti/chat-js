import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import type { ImageArtifact } from "@/chatjs/integrations/artifacts/images";
import { db } from "@/lib/db/client";
import { withOwnedBranch } from "@/lib/db/owned-branches";
import { ownedChatBranches } from "@/lib/db/owned-chats";
import { imageGalleryEntry as entries } from "./image-gallery-schema";
import type { GalleryFormat, GalleryOrder } from "./gallery-types";

export const saveImages = async (
  ownerId: string,
  branchId: string,
  callId: string,
  images: readonly ImageArtifact[]
) => {
  await withOwnedBranch(
    { ownerId, branchId, lock: "share" },
    async ({ tx, referencedFileKeys }) => {
      const keys = images.flatMap((image) =>
        image.source.kind === "file" ? [image.source.key] : []
      );
      const available = await referencedFileKeys(keys);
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
    }
  );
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
  const branches = ownedChatBranches(ownerId);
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
      chatId: branches.chatId,
      chatTitle: branches.title,
    })
    .from(entries)
    .innerJoin(branches, eq(entries.branchId, branches.branchId))
    .where(
      and(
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
