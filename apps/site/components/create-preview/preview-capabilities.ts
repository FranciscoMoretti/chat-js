import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import { hasPluginEntry } from "../../../../packages/registry/plugin-entry";
import type { WebApplicationId } from "../../../../packages/registry/applications";
import { webApplicationIds } from "../../../../packages/registry/applications";

// Host capabilities, separate from what can be installed. Keep this serializable
// so the configurator never imports production plugin controllers.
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
  address,
}: InstallationCatalogItem) => {
  if (definition?.kind !== "plugin") {
    return "Tool examples";
  }
  const { id } = definition;
  const live = hasPluginEntry(definition, "app-ui.ts");
  if (address !== undefined) {
    return live || hasPluginEntry(definition, "layout-ui.ts")
      ? "Not previewed"
      : "Server only";
  }
  if (
    id === "attachment-uploads" ||
    id === "image-gallery" ||
    id === "parallel-responses" ||
    id === "model-picker" ||
    id === "model-preferences" ||
    id === "ai-titles"
  ) {
    return "Sample preview";
  }
  if (live) {
    return "Live preview";
  }
  if (id === "guest-chat") {
    return "Preview as Guest";
  }
  if (definition.requiresCapabilities?.includes("desktop") === true) {
    return "Desktop app only";
  }
  return hasPluginEntry(definition, "layout-ui.ts")
    ? "Not previewed"
    : "Server only";
};
