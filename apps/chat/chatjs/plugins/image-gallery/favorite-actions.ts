"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getAccountUserId } from "@/lib/account-session";
import { db } from "@/lib/db/client";
import { ownedBranches } from "@/lib/db/owned-branches";
import { imageGalleryEntry } from "./image-gallery-schema";

const imageId = z.number().int().positive();

export const setImageFavorite = async (
  id: number,
  favorite: boolean
): Promise<void> => {
  const userId = await getAccountUserId(await headers());
  if (userId === null) {
    throw new Error("Sign in to save favorites.");
  }
  const branches = ownedBranches(userId);
  await db
    .update(imageGalleryEntry)
    .set({ favorite: z.boolean().parse(favorite) })
    .where(
      and(
        eq(imageGalleryEntry.id, imageId.parse(id)),
        inArray(
          imageGalleryEntry.branchId,
          db.select({ id: branches.branchId }).from(branches)
        )
      )
    );
  revalidatePath("/gallery");
};
