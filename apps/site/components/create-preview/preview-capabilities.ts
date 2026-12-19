import { publicBoardPreviewSchema } from "../../../../packages/registry/metadata";
import { matchesCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import { hasPluginEntry } from "../../../../packages/registry/plugin-entry";
import type { WebApplicationId } from "../../../../packages/registry/applications";
import {
  applications,
  pluginIssue,
  webApplicationIds,
} from "../../../../packages/registry/applications";

// Host capabilities, separate from what can be installed. Keep this serializable
// so the configurator never imports production plugin controllers.
export const galleryPlugin = "image-gallery";
export const galleryPreviewScene = "preview-gallery";

export const previewScenes = {
  chat: [
    { name: "preview-02", title: "Conversation" },
    { name: "preview", title: "New chat" },
    { name: "preview-tools", title: "Tool examples" },
  ],
  board: [
    { name: "preview-board-thread", title: "Thread" },
    { name: "preview-board-channel", title: "Channel" },
    { name: "preview-board-tasks", title: "Tasks" },
  ],
} as const satisfies Partial<
  Record<WebApplicationId, readonly { name: string; title: string }[]>
>;

export type PreviewApplication = keyof typeof previewScenes;
export const hasVisualPreview = (id: string): id is PreviewApplication =>
  Object.hasOwn(previewScenes, id);

export const previewApplication = (item: string) =>
  webApplicationIds
    .filter(hasVisualPreview)
    .find((id) => previewScenes[id].some(({ name }) => name === item)) ??
  "chat";

export const pluginPreviewLabel = ({
  definition,
  preview,
  boardPreview,
  address,
}: InstallationCatalogItem) => {
  if (definition?.kind !== "plugin") {
    return "Tool examples";
  }
  const live = hasPluginEntry(definition, "app-ui.ts");
  if (address !== undefined) {
    return live || hasPluginEntry(definition, "layout-ui.ts")
      ? "Not previewed"
      : "Server only";
  }
  if (preview === "sample" || boardPreview === "notification") {
    return "Sample preview";
  }
  if (preview === "installed") {
    return "Installed app only";
  }
  if (preview === "guest") {
    return "Preview as Guest";
  }
  if (live) {
    return "Live preview";
  }
  if (definition.requiresCapabilities?.includes("desktop") === true) {
    return "Desktop app only";
  }
  return hasPluginEntry(definition, "layout-ui.ts")
    ? "Not previewed"
    : "Server only";
};

// A registry can point at a local example. Never load code or assets from its metadata.
export const boardExample = (item: InstallationCatalogItem) => {
  const example = item.boardPreview;
  return item.address === undefined
    ? example
    : publicBoardPreviewSchema.safeParse(example).data;
};

export const boardExamples = (
  catalog: readonly InstallationCatalogItem[],
  plugins: readonly string[]
) =>
  plugins.flatMap((source) => {
    const item = catalog.find(
      (candidate) =>
        candidate.definition?.kind === "plugin" &&
        pluginIssue(applications.board, candidate.definition) === undefined &&
        matchesCatalogItem(candidate, source)
    );
    const example = item && boardExample(item);
    return example ? [{ source, example }] : [];
  });
