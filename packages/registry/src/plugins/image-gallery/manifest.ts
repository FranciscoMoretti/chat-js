import { definePluginItem } from "../define-item";

const pluginDirectory = "chatjs/plugins/image-gallery";
const files = [
  "chat-ui.ts",
  "chat-server.ts",
  "favorites.ts",
  "gallery.tsx",
  "gallery-link.tsx",
  "gallery-viewer.tsx",
  "gallery.css",
  "hook.ts",
  "page.tsx",
  "queries.ts",
  "image-gallery-schema.ts",
  "gallery-types.ts",
];
const adapters = [
  "agent/hooks/image-gallery.ts",
  "app/(chat)/gallery/page.tsx",
];

export const imageGalleryItem = definePluginItem(
  {
    name: "image-gallery",
    title: "Image Gallery",
    description:
      "Browse, favorite, and download generated images from your chats.",
    dependencies: ["drizzle-orm", "lucide-react", "sonner", "zod"],
    registryDependencies: ["@chatjs/image-viewer"],
    files: [
      ...files.map((file) => ({
        path: `src/plugins/image-gallery/src/${file}`,
        target: `~/${pluginDirectory}/${file}`,
        type: "registry:file" as const,
      })),
      ...adapters.map((file) => ({
        path: `src/plugins/image-gallery/adapters/${file}`,
        target: `~/${file}`,
        type: "registry:file" as const,
      })),
    ],
  },
  {
    uiBase: "base",
    requiresPlugins: ["image-viewer"],
    databaseSchemas: [`${pluginDirectory}/image-gallery-schema.ts`],
  }
);
