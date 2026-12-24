import { defineToolItem } from "../../../authoring";

export default defineToolItem({
  id: "deep-research",
  publication: {
    contractVersion: 1,
    format: "report",
    executionIdentities: ["user", "service"],
  },
  title: "Deep research",
  description:
    "Research with installed EVE capabilities; produces a sandbox report. ChatJS adds optional progress UI.",
  dependencies: ["lucide-react"],
  registryDependencies: [
    "@chatjs/generated-files",
    "@chatjs/file-artifact-card",
  ],
  agentCategory: "extension",
  requiresChatJS: false,
  native: {
    layout: "agent",
    dependencies: ["eve", "zod"],
  },
  tools: [
    {
      accounting: "none",
      composer: {
        icon: "Telescope",
        name: "Deep Research",
        shortName: "Research",
      },
      rendererExport: "DeepResearchRenderer",
      toolExport: "deepResearch",
      workflow: true,
    },
  ],
  channelSupport: {
    web: "supported",
    slack: "unverified",
  },
});
