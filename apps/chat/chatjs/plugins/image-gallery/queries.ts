import { z } from "zod";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { ImageArtifact } from "@/chatjs/shared/artifacts/images";
import { getDb } from "@/lib/db/client";
import { withOwnedBranch } from "@/lib/db/owned-branches";
import { ownedChatBranches } from "@/lib/db/owned-chats";
import { imageGalleryEntry as entries } from "./database/tables";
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
const cursorSchema = z.tuple([
  z.iso.datetime(),
  z.coerce.number().int().positive().max(2_147_483_647),
]);
const isSvg = sql`(${entries.source}->>'kind' = 'svg')`;
export const listImages = async (
  ownerId: string,
  options: {
    cursor?: string;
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
  // Keep the full database timestamp so the cursor survives deletion and
  // rows in the same millisecond remain correctly ordered.
  const sort = oldest ? asc : desc;
  const anchor = cursorSchema.safeParse(cursor?.split("|"));
  const rows = await getDb()
    .select({
      id: entries.id,
      name: entries.name,
      source: entries.source,
      favorite: entries.favorite,
      createdAt: sql<string>`to_char(${entries.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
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
        anchor.success
          ? sql`(${entries.createdAt}, ${entries.id}) ${oldest ? sql`>` : sql`<`} (${anchor.data[0]}::timestamptz, ${anchor.data[1]}::integer)`
          : undefined
      )
    )
    .orderBy(sort(entries.createdAt), sort(entries.id))
    .limit(PAGE_SIZE + 1);
  const items = rows.slice(0, PAGE_SIZE);
  const last = items.at(-1);
  return {
    items,
    next:
      rows.length > PAGE_SIZE && last
        ? `${last.createdAt}|${last.id}`
        : undefined,
  };
};
