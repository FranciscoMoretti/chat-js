import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Research reports",
  nativeTool: { source: "@chatjs/deep-research", name: "deepResearch" },
  dependencies: ["zod"],
  apps: {
    chat: {
      description:
        "Show research progress and save completed reports as conversation files.",
      dependencies: ["lucide-react", "@tanstack/react-query"],
      registryDependencies: [
        "@chatjs/generated-files",
        "@chatjs/file-artifact-card",
        "@chatjs/artifact-download",
      ],
    },
    board: {
      description: "Post completed reports to their originating Board threads.",
    },
  },
});
