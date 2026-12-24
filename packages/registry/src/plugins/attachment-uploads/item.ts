import { definePluginItem } from "../../../authoring";

export default [
  definePluginItem({
    id: "attachment-uploads",
    title: "Attachment uploads",
    description:
      "User attachment picker, camera, paste/drop, preprocessing and upload endpoint",
    dependencies: [
      "lucide-react",
      "sonner",
      "browser-image-compression@^2.0.2",
    ],
    preview: "sample",
    uiBase: "base",
    requiresApp: "chat",
    requiresStorage: true,
  }),
  definePluginItem({
    id: "attachment-uploads",
    title: "Attachment uploads",
    description: "Pick, paste or drop files into Board channels and threads.",
    registryDependencies: ["button"],
    preview: "sample",
    boardPreview: "thread",
    uiBase: "base",
    requiresApp: "board",
  }),
];
