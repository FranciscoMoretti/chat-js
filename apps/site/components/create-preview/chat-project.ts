import type { PreviewDefinition } from "../create-project";

export const galleryPreviewScene = "preview-gallery";
export default {
  scenes: [
    { name: "preview-02", title: "Conversation", shortTitle: "Chat" },
    { name: "preview", title: "New chat" },
    { name: "preview-tools", title: "Tool examples", shortTitle: "Tools" },
    { name: galleryPreviewScene, title: "Library", plugin: "image-gallery" },
  ],
  guestPlugin: "guest-chat",
} satisfies PreviewDefinition;
