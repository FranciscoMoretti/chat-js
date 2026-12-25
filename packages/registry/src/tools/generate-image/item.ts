import { defineToolItem } from "../../../authoring";

export default defineToolItem({
  id: "generate-image",
  title: "Generate image",
  description:
    "Generate and edit images using the selected gateway and storage",
  dependencies: ["ai", "zod", "lucide-react"],
  registryDependencies: [
    "@chatjs/media-generation",
    "@chatjs/image-artifacts",
    "@chatjs/image-actions",
  ],
  agentCategory: "tool",
  requiresChatJS: true,
  config: {
    key: "image",
  },
  requiresGateway: ["image"],
  requiresStorage: true,
  slot: "generateImage",
  channelSupport: {
    web: "supported",
    slack: "unverified",
  },
  composer: {
    icon: "Images",
    name: "Create an image",
    shortName: "Image",
  },
});
