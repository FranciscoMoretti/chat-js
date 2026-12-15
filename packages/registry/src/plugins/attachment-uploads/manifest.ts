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
  },
  {
    uiBase: "base",
    requiresStorage: true,
  }
);
