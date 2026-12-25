import { expect, test, vi } from "vitest";
import { commands, page } from "vitest/browser";
import ChatLayout from "@/app/(chat)/layout";
import GalleryPage from "@/app/(chat)/gallery/page";
import type { GalleryImage } from "@/chatjs/plugins/image-gallery/gallery-types";
import { signedIn } from "./fixtures";
import { captureVariants, renderRoute } from "./render";

const { listImages } = vi.hoisted(() => ({
  listImages: vi.fn<() => Promise<{ items: GalleryImage[]; next?: string }>>(),
}));
vi.mock("@/chatjs/plugins/image-gallery/queries", () => ({ listImages }));
vi.mock("@/chatjs/plugins/image-gallery/favorite-actions", () => ({
  setImageFavorite: vi.fn(),
}));

const rasterKey = "fixturefixturefixtureimg.png";
const rasterImage =
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAw0lEQVR4nO3ZsRHDMAwEQRWibl2GO3MhSu0WABDE0/M38zlvU+L6Pp+/3iUvAKAuAKAuAKAuAKAuAKAuOAtwv1+RnQgIprczGgCF9EbGEmAxvYVRBzTWrxiKgPb6sqEC2FRfM6QBW+sLhhxgoD5rcAKM1acMNoDh+rjBAyCpDxoAAAAAAAAAAAAAHGqIhNkA5g3BKifApCGeZAaYMaR6/P5GtxoKJa73gXZDucH7RrbIaHmXO7F6ANQDoB4A9QCoB0C9H346fFBxVvHqAAAAAElFTkSuQmCC";

const createdAt = "2026-03-20T12:00:00Z";
const chatId = "8289cc1a-00d3-49d9-98bb-abc786addeeb";
const branchId = "2649cc1a-00d3-49d9-98bb-abc786addeeb";
const vector: GalleryImage = {
  id: 1,
  name: "Kingfisher woodcut",
  source: {
    kind: "svg",
    markup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100"><rect width="120" height="100" fill="#f4dec0"/><path fill="#0b7279" d="M12 49l40-19 26 12 29 1-25 10-19 26-11-23z"/><circle cx="75" cy="43" r="2.5" fill="#222"/></svg>',
  },
  favorite: true,
  createdAt,
  branchId,
  chatId,
  chatTitle: "Kingfisher woodcuts",
};
const raster: GalleryImage = {
  id: 2,
  name: "Atlantic lighthouse",
  source: {
    kind: "file",
    key: rasterKey,
    mediaType: "image/png",
  },
  favorite: false,
  createdAt,
  branchId,
  chatId,
  chatTitle: "Coastal photographs",
};

const renderLibrary = async (searchParams: { before?: string[] } = {}) => {
  await renderRoute(
    <ChatLayout>
      <GalleryPage searchParams={Promise.resolve(searchParams)} />
    </ChatLayout>,
    { ...signedIn, path: "/gallery" }
  );
};

test("the library shows generated SVG and raster images and their format-specific actions", async () => {
  listImages.mockResolvedValue({
    items: [vector, raster],
    next: `${createdAt}|2`,
  });
  await commands.galleryImage(rasterKey, rasterImage);
  await renderLibrary();
  await expect
    .element(page.getByRole("link", { name: "More images" }))
    .toHaveAttribute(
      "href",
      `/gallery?before=${encodeURIComponent(`${createdAt}|2`)}`
    );
  const svg = page.getByRole("button", { name: /Kingfisher woodcut/u });
  await expect.element(svg).toBeVisible();
  const png = page.getByRole("button", { name: /Atlantic lighthouse/u });
  await expect.element(png).toBeVisible();
  await expect.element(png.getByText("png", { exact: true })).toBeVisible();
  await captureVariants("mixed image library");
  await svg.click();
  const dialog = page.getByRole("dialog");
  await expect
    .element(dialog.getByRole("button", { name: "View source" }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole("link", { name: "Download SVG" }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole("link", { name: "Source chat" }))
    .toHaveAttribute("href", `/chat/${branchId}`);
  await captureVariants("SVG viewer");
  await dialog.getByRole("button", { name: "View source" }).click();
  await expect
    .element(dialog.getByText(/viewBox/u))
    .toHaveTextContent("viewBox");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await png.click();
  const pngViewer = page.getByRole("dialog", { name: "Atlantic lighthouse" });
  const image = pngViewer.getByRole("img", { name: "Atlantic lighthouse" });
  await expect.element(image).toBeVisible();
  await expect
    .poll(() => {
      const element = image.element();
      return element instanceof HTMLImageElement ? element.naturalWidth : 0;
    })
    .toBeGreaterThan(0);
  await expect
    .element(pngViewer.getByRole("link", { name: "Download PNG" }))
    .toHaveAttribute(
      "href",
      `/api/files/${rasterKey}?download=atlantic-lighthouse.png`
    );
  await expect
    .element(pngViewer.getByRole("button", { name: "View source" }))
    .not.toBeInTheDocument();
  await captureVariants("raster image viewer");
});

test("a repeated cursor shows the first page and the empty library links back to chat", async () => {
  listImages.mockResolvedValue({ items: [] });
  await renderLibrary({ before: ["a", "b"] });
  expect(listImages).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({ cursor: undefined })
  );
  await expect.element(page.getByText("Your library is empty.")).toBeVisible();
  await expect
    .element(page.getByRole("link", { name: "Create an image" }))
    .toBeVisible();
});
