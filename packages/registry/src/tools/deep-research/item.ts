import { defineToolItem } from "../../../authoring";

export default defineToolItem({
  id: "deep-research",
  publication: {
    contractVersion: 1,
    format: "report",
    executionIdentities: ["user", "service"],
  },
  title: "Deep Research",
  description:
    "Research a topic and save a Markdown report in the agent workspace.",
  dependencies: ["eve", "zod"],
  agentCategory: "extension",
  requiresChatJS: false,
  native: {
    layout: "agent",
    dependencies: ["eve", "zod"],
  },
  tools: [
    {
      accounting: "none",
      toolExport: "deepResearch",
      workflow: true,
    },
  ],
  channelSupport: {
    web: "supported",
    slack: "unverified",
  },
});
