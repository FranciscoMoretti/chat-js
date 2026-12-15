import { definePluginItem } from "../define-item";

export const imageViewerItem = definePluginItem(
  {
    registryDependencies: ["@chatjs/image-actions"],
    name: "image-viewer",
    title: "Image viewer",
    description:
      "Open image artifacts in a full-screen viewer. Optional for image generation.",
    dependencies: ["lucide-react"],
  },
  {
    uiBase: "base",
  }
);
