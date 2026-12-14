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
} as const;

export const previewApplication = (item: string) =>
  webApplicationIds.find((id) =>
    previewScenes[id].some(({ name }) => name === item)
  ) ?? "chat";

export const livePreviewPlugins = [
  "streamdown-math",
  "streamdown-mermaid",
  "image-viewer",
  "image-gallery",
  "video-viewer",
  "spreadsheet-viewer",
  "mcp",
  "sharing",
  "followup-suggestions",
  "parallel-responses",
  "feedback",
  "projects",
  "credits",
  "search",
  "model-preferences",
  "attachment-uploads",
] as const;

export const pluginPreviewLabel = (id: string, hasClient: boolean) => {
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
  if (livePreviewPlugins.some((plugin) => plugin === id)) {
    return "Live preview";
  }
  if (id === "guest-chat") {
    return "Preview as Guest";
  }
  if (id === "desktop") {
    return "Desktop app only";
  }
  return hasClient ? "Not previewed" : "Server only";
};
