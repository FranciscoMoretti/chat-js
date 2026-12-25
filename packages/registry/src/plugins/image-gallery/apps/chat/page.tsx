import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getAccountUserId } from "@/lib/account-session";
import { setImageFavorite } from "./favorite-actions";
import { Gallery } from "./gallery";
import { listImages } from "./queries";

interface GalleryPageProps {
  readonly searchParams: Promise<{
    readonly before?: string | string[];
    readonly sort?: string | string[];
    readonly filter?: string | string[];
    readonly format?: string | string[];
    readonly group?: string | string[];
  }>;
}

const Library = async ({ searchParams }: GalleryPageProps) => {
  const userId = await getAccountUserId(await headers());
  if (userId === null) {
    redirect("/login");
  }
  const params = await searchParams;
  const order = params.sort === "oldest" ? "oldest" : "newest";
  const favorites = params.filter === "favorites";
  const format =
    params.format === "svg" || params.format === "raster"
      ? params.format
      : "all";
  const group = params.group === "conversation" ? "conversation" : "date";
  const page = await listImages(userId, {
    cursor: typeof params.before === "string" ? params.before : undefined,
    order,
    favorites,
    format,
  });
  return (
    <Gallery
      {...page}
      order={order}
      favorites={favorites}
      favoriteAction={setImageFavorite}
      format={format}
      group={group}
    />
  );
};

const GalleryPage = (props: GalleryPageProps) => (
  <Suspense fallback={<p className="p-6">Loading library…</p>}>
    <Library {...props} />
  </Suspense>
);

export default GalleryPage;
