import { definePluginItem } from "../define-item";

export const streamdownMathItem = definePluginItem(
  {
    name: "streamdown-math",
    boardPreview: "math",
    title: "Math equations",
    description: "Typeset LaTeX equations in Markdown responses with KaTeX.",
    dependencies: ["@streamdown/math", "katex"],
  },
  { requiresCapabilities: ["markdown"] }
);
