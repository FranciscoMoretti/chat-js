import { defineToolItem } from "../../../authoring";

export default defineToolItem({
  id: "generate-video",
  title: "Generate video",
  description: "Generate videos using the selected gateway and storage",
  dependencies: ["ai", "zod"],
  registryDependencies: [
    "@chatjs/media-generation",
    "@chatjs/video-player",
    "@chatjs/artifact-download",
  ],
  agentCategory: "tool",
  requiresChatJS: true,
  config: {
    key: "video",
  },
  requiresGateway: ["video"],
  requiresStorage: true,
  slot: "generateVideo",
  channelSupport: {
    web: "supported",
    slack: "unverified",
  },
  composer: {
    icon: "Video",
    name: "Create a video",
    shortName: "Video",
  },
});
