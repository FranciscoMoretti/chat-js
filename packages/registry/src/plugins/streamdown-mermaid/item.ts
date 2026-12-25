import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "streamdown-mermaid",
  title: "Mermaid diagrams",
  description: "Render Mermaid code fences as diagrams in Markdown responses.",
  dependencies: ["@streamdown/mermaid"],
  boardPreview: "diagram",
  streamdown: ["mermaid"],
  requiresCapabilities: ["markdown"],
});
