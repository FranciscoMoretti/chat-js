"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getAccountUserId } from "@/lib/account-session";
import { getDb } from "@/lib/db/client";
import { ownedBranches } from "@/lib/db/owned-branches";
import { imageGalleryEntry } from "./database/tables";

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
  await getDb()
    .update(imageGalleryEntry)
    .set({ favorite: z.boolean().parse(favorite) })
    .where(
      and(
        eq(imageGalleryEntry.id, imageId.parse(id)),
        inArray(
          imageGalleryEntry.branchId,
          getDb().select({ id: branches.branchId }).from(branches)
        )
      )
    );
  revalidatePath("/gallery");
};
