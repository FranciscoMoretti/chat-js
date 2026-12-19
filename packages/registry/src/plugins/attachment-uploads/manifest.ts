import registryPackage from "../../../package.json" with { type: "json" };
import { definePluginItem } from "../define-item";

export const attachmentUploadsItem = definePluginItem(
  {
    dependencies: [
      "lucide-react",
      "sonner",
      `browser-image-compression@${registryPackage.devDependencies["browser-image-compression"]}`,
    ],
    description:
      "User attachment picker, camera, paste/drop, preprocessing and upload endpoint",
    name: "attachment-uploads",
    preview: "sample",
    title: "Attachment uploads",
    integration: "conversation",
  },
  {
    uiBase: "base",
    requiresStorage: true,
  }
);

export const boardAttachmentUploadsItem = definePluginItem(
  {
    name: "attachment-uploads",
    preview: "sample",
    title: "Attachment uploads",
    integration: "board",
    boardPreview: "thread",
    description: "Pick, paste or drop files into Board channels and threads.",
    registryDependencies: ["button"],
  },
  { uiBase: "base" }
);
