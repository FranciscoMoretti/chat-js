import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Multi-Agent",
  description:
    "Create named agents with their own models, instructions and Board task claims.",
  requiresApp: "board",
  dependencies: ["lucide-react", "sonner", "zod"],
  registryDependencies: [
    "button",
    "command",
    "dialog",
    "input",
    "textarea",
    "sidebar",
  ],
  uiBase: "base",
});
