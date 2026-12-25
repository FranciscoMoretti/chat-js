import { definePluginItem } from "../../../authoring";

const nativeTool = { source: "@chatjs/deep-research", name: "deepResearch" };
export default [
  definePluginItem({
    id: "research-reports",
    title: "Research reports",
    description:
      "Show research progress and save completed reports as conversation files.",
    requiresApp: "chat",
    nativeTool,
    dependencies: ["zod", "lucide-react", "@tanstack/react-query"],
    registryDependencies: [
      "@chatjs/generated-files",
      "@chatjs/file-artifact-card",
      "@chatjs/artifact-download",
    ],
  }),
  definePluginItem({
    id: "research-reports",
    title: "Research reports",
    description: "Post completed reports to their originating Board threads.",
    requiresApp: "board",
    dependencies: ["zod"],
    nativeTool,
  }),
];
