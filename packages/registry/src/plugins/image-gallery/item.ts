import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Image Gallery",
  description:
    "Browse, favorite, and download generated images from your chats.",
  dependencies: ["drizzle-orm", "lucide-react", "sonner", "zod"],
  registryDependencies: [
    "@chatjs/image-artifacts",
    "@chatjs/image-modal",
    "@chatjs/conversation-maintenance",
  ],
  preview: "sample",
  uiBase: "base",
});
