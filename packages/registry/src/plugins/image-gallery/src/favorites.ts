"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { eveConversation } from "@/lib/db/schema";
import { imageGalleryEntry } from "./image-gallery-schema";

const imageId = z.number().int().positive();

export const setImageFavorite = async (
  id: number,
  favorite: boolean
): Promise<void> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new Error("Sign in to save favorites.");
  }
  const branches = db
    .select({ id: eveConversation.id })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, session.user.id),
        eq(eveConversation.state, "bound")
      )
    );
  await db
    .update(imageGalleryEntry)
    .set({ favorite: z.boolean().parse(favorite) })
    .where(
      and(
        eq(imageGalleryEntry.id, imageId.parse(id)),
        inArray(imageGalleryEntry.branchId, branches)
      )
    );
  revalidatePath("/gallery");
};
