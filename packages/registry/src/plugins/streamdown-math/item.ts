import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Math equations",
  description: "Typeset LaTeX equations in Markdown responses with KaTeX.",
  dependencies: ["@streamdown/math", "katex"],
  boardPreview: "math",
  streamdown: ["math"],
  requiresCapabilities: ["markdown"],
});
