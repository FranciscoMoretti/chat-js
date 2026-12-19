import { definePluginItem } from "../define-item";

export const imageViewerItem = definePluginItem(
  {
    registryDependencies: ["@chatjs/viewer-action", "@chatjs/image-actions"],
    name: "image-viewer",
    boardPreview: "image",
    title: "Image viewer",
    description: "Open attached and generated images in a full-screen viewer.",
    dependencies: ["lucide-react"],
  },
  {
    uiBase: "base",
    requiresCapabilities: ["file-viewer-actions"],
  }
);
