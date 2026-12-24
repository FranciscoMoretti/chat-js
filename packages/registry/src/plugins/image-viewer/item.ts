import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "image-viewer",
  title: "Image viewer",
  description: "Open attached and generated images in a full-screen viewer.",
  dependencies: ["lucide-react"],
  registryDependencies: ["@chatjs/viewer-action", "@chatjs/image-actions"],
  boardPreview: "image",
  uiBase: "base",
  requiresCapabilities: ["file-viewer-actions"],
});
