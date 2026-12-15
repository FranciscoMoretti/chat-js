import { toolFiles } from "./src/tools/conventions";
import type { RegistryItem } from "shadcn/schema";
import { toolDefinitionSchema } from "./metadata";

export const attachWorkspaceFileItem: RegistryItem = {
  registryDependencies: [
    "@chatjs/generated-files",
    "@chatjs/file-artifact-card",
  ],
  name: "attach-workspace-file",
  type: "registry:item",
  description:
    "Attach workspace files to the conversation as downloads, or import earlier files into the workspace for revision.",
  dependencies: ["eve", "zod", "lucide-react"],
  files: toolFiles("attach-workspace-file"),
  meta: {
    chatjs: toolDefinitionSchema.parse({
      contractVersion: 1,
      id: "attach-workspace-file",
      kind: "tool",
      agentCategory: "tool",
      requiresChatJS: true,
      requiresStorage: true,
      channelSupport: { web: "supported", slack: "unsupported" },
      tools: [
        { toolExport: "import_file", accounting: "none" },
        {
          toolExport: "attach_workspace_file",
          rendererExport: "AttachWorkspaceFileRenderer",
          accounting: "none",
        },
      ],
    }),
  },
};
