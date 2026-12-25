import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "streamdown-math",
  title: "Math equations",
  description: "Typeset LaTeX equations in Markdown responses with KaTeX.",
  dependencies: ["@streamdown/math", "katex"],
  boardPreview: "math",
  streamdown: ["math"],
  requiresCapabilities: ["markdown"],
});
