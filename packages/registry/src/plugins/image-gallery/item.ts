import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "image-gallery",
  title: "Image Gallery",
  description:
    "Browse, favorite, and download generated images from your chats.",
  dependencies: ["drizzle-orm", "lucide-react", "sonner", "zod"],
  registryDependencies: [
    "@chatjs/image-artifacts",
    "@chatjs/image-actions",
    "@chatjs/image-viewer",
  ],
  preview: "sample",
  uiBase: "base",
  requiresApp: "chat",
  databaseSchemas: ["chatjs/plugins/image-gallery/image-gallery-schema.ts"],
  requiresPlugins: ["image-viewer"],
});
