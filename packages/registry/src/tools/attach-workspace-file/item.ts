import { defineToolItem } from "../../../authoring";

export default defineToolItem({
  id: "attach-workspace-file",
  title: "Attach workspace file",
  description:
    "Attach workspace files to the conversation as downloads, or import earlier files into the workspace for revision.",
  dependencies: ["eve", "zod", "lucide-react"],
  registryDependencies: [
    "@chatjs/generated-files",
    "@chatjs/file-artifact-card",
  ],
  agentCategory: "tool",
  requiresChatJS: true,
  channelSupport: {
    web: "supported",
    slack: "unsupported",
  },
  requiresStorage: true,
  tools: [
    {
      accounting: "none",
      toolExport: "import_file",
    },
    {
      accounting: "none",
      rendererExport: "AttachWorkspaceFileRenderer",
      toolExport: "attach_workspace_file",
    },
  ],
});
