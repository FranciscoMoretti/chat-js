import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/lib/auth";
import { setImageFavorite } from "./favorite-actions";
import { Gallery } from "./gallery";
import { listImages } from "./queries";

interface GalleryPageProps {
  readonly searchParams: Promise<{
    readonly before?: string;
    readonly sort?: string;
    readonly filter?: string;
    readonly format?: string;
    readonly group?: string;
  }>;
}

const Library = async ({ searchParams }: GalleryPageProps) => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    redirect("/login");
  }
  const params = await searchParams;
  const cursor = Number(params.before);
  const order = params.sort === "oldest" ? "oldest" : "newest";
  const favorites = params.filter === "favorites";
  const format =
    params.format === "svg" || params.format === "raster"
      ? params.format
      : "all";
  const group = params.group === "conversation" ? "conversation" : "date";
  const page = await listImages(session.user.id, {
    cursor: Number.isSafeInteger(cursor) && cursor > 0 ? cursor : undefined,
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
