import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { BoardPreviewExample } from "./board-project";
import { z } from "zod";
import {
  installationCatalogItem,
  installableItems,
} from "../../../../packages/registry/installation-catalog";
import { boardPreviewSchema } from "./board-project";

const previewMode = z.enum(["sample", "installed", "guest"]);
export interface PreviewCatalogItem extends InstallationCatalogItem {
  preview?: z.infer<typeof previewMode>;
  boardPreview?: BoardPreviewExample;
}

// Only local scene identifiers cross into the browser. External registry
// addresses are further restricted by the preview that owns the scene.
export const previewCatalogItem = (
  item: Parameters<typeof installationCatalogItem>[0]
): PreviewCatalogItem => {
  const boardPreview = boardPreviewSchema.safeParse(
    item.meta?.boardPreview
  ).data;
  const preview = previewMode.safeParse(item.meta?.preview).data;
  return {
    ...installationCatalogItem(item),
    preview: boardPreview === "notification" ? "sample" : preview,
    boardPreview,
  };
};
export const previewCatalog = (
  items: Parameters<typeof installableItems>[0]
): PreviewCatalogItem[] => installableItems(items).map(previewCatalogItem);
