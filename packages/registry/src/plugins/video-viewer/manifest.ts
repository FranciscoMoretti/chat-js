import { definePluginItem } from "../define-item";

export const videoViewerItem = definePluginItem(
  {
    registryDependencies: ["@chatjs/video-player", "@chatjs/artifact-download"],
    name: "video-viewer",
    title: "Video viewer",
    description:
      "Open video artifacts in a larger player. Optional for video generation.",
    dependencies: ["lucide-react"],
  },
  {
    uiBase: "base",
  }
);
