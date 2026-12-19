import { definePluginItem } from "../define-item";

export const streamdownMermaidItem = definePluginItem(
  {
    name: "streamdown-mermaid",
    boardPreview: "diagram",
    title: "Mermaid diagrams",
    description:
      "Render Mermaid code fences as diagrams in Markdown responses.",
    dependencies: ["@streamdown/mermaid"],
  },
  { requiresCapabilities: ["markdown"] }
);
