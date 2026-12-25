import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Image viewer",
  description: "Open attached and generated images in a full-screen viewer.",
  dependencies: ["lucide-react"],
  registryDependencies: ["@chatjs/viewer-action", "@chatjs/image-modal"],
  boardPreview: "image",
  uiBase: "base",
  requiresCapabilities: ["file-viewer-actions"],
});
