import { definePluginItem } from "../define-item";

export const videoViewerItem = definePluginItem(
  {
    registryDependencies: [
      "@chatjs/viewer-action",
      "@chatjs/video-player",
      "@chatjs/artifact-download",
    ],
    name: "video-viewer",
    title: "Video viewer",
    description: "Open attached and generated videos in a larger player.",
    dependencies: ["lucide-react"],
  },
  {
    uiBase: "base",
    requiresCapabilities: ["file-viewer-actions"],
  }
);
