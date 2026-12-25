import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Attachment uploads",
  preview: "sample",
  uiBase: "base",
  apps: {
    chat: {
      description:
        "User attachment picker, camera, paste/drop, preprocessing and upload endpoint",
      dependencies: [
        "lucide-react",
        "sonner",
        "browser-image-compression@^2.0.2",
      ],
      requiresStorage: true,
    },
    board: {
      description: "Pick, paste or drop files into Board channels and threads.",
      registryDependencies: ["button"],
      boardPreview: "thread",
    },
  },
});
