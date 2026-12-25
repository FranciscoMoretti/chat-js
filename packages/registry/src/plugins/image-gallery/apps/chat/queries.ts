import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { ImageArtifact } from "@/chatjs/shared/artifacts/images";
import { db } from "@/lib/db/client";
import { withOwnedBranch } from "@/lib/db/owned-branches";
import { ownedChatBranches } from "@/lib/db/owned-chats";
import { imageGalleryEntry as entries } from "./image-gallery-schema";
import type { GalleryFormat, GalleryOrder } from "./gallery-types";

export const saveImages = async (
  {
    ownerId,
    branchId,
    sessionId,
  }: { ownerId: string; branchId: string; sessionId: string },
  callId: string,
  images: readonly ImageArtifact[],
  createdAt?: string
) => {
  await withOwnedBranch(
    { ownerId, branchId, lock: "share" },
    async ({ tx, referencedFileKeys, sessionId: boundSession }) => {
      if (boundSession !== sessionId) {
        return;
      }
      const keys = images.flatMap((image) =>
        image.source.kind === "file" ? [image.source.key] : []
      );
      const available = await referencedFileKeys(keys);
      const rows = images.flatMap(({ id, name, source }) =>
        source.kind === "svg" || available.has(source.key)
          ? [{ branchId, callId, artifactId: id, name, source, createdAt }]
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
  // A recovered receipt can predate every existing row. Resolve the numeric
  // cursor inside the owner scope and use the same pair as the sort order.
  const sort = oldest ? asc : desc;
  const anchor =
    cursor === undefined
      ? undefined
      : db
          .select({ createdAt: entries.createdAt, id: entries.id })
          .from(entries)
          .innerJoin(branches, eq(entries.branchId, branches.branchId))
          .where(eq(entries.id, cursor));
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
        anchor &&
          sql`(${entries.createdAt}, ${entries.id}) ${oldest ? sql`>` : sql`<`} ${anchor}`
      )
    )
    .orderBy(sort(entries.createdAt), sort(entries.id))
    .limit(PAGE_SIZE + 1);
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items,
    next: rows.length > PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
};
