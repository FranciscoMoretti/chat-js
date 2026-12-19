import { definePluginItem } from "../define-item";

export const imageGalleryItem = definePluginItem(
  {
    name: "image-gallery",
    preview: "sample",
    integration: "conversation",
    title: "Image Gallery",
    description:
      "Browse, favorite, and download generated images from your chats.",
    dependencies: ["drizzle-orm", "lucide-react", "sonner", "zod"],
    registryDependencies: [
      "@chatjs/image-artifacts",
      "@chatjs/image-actions",
      "@chatjs/image-viewer",
    ],
  },
  {
    uiBase: "base",
    requiresPlugins: ["image-viewer"],
    databaseSchemas: ["chatjs/plugins/image-gallery/image-gallery-schema.ts"],
  }
);
