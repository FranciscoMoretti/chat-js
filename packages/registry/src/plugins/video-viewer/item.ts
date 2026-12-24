import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "video-viewer",
  title: "Video viewer",
  description: "Open attached and generated videos in a larger player.",
  dependencies: ["lucide-react"],
  registryDependencies: [
    "@chatjs/viewer-action",
    "@chatjs/video-player",
    "@chatjs/artifact-download",
  ],
  boardPreview: "video",
  uiBase: "base",
  requiresCapabilities: ["file-viewer-actions"],
});
