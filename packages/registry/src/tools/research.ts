import { toolFiles, singleTool } from "./conventions";
import { researchCapability } from "../../report-capabilities";
import type { RegistryItem } from "shadcn/schema";

import { toolDefinitionSchema } from "../../metadata";

const files = toolFiles("deep-research").map((file) => ({
  ...file,
  target: file.target.replace(
    "agent/tools/deep-research.ts",
    "agent/tools/deepResearch.ts"
  ),
}));
const researchAgentFiles = files
  .filter((file) => file.target.startsWith("~/agent/"))
  .map((file) => file.target.slice("~/".length));
const researchAgentDirectories = ["agent/lib/research"];

const researchItem: RegistryItem = {
  dependencies: ["lucide-react"],
  description:
    "Research with installed EVE capabilities; produces a sandbox report. ChatJS adds optional progress UI.",
  files,
  meta: {
    chatjs: toolDefinitionSchema.parse({
      agentCategory: "extension",
      contractVersion: 1,
      id: "deep-research",
      kind: "tool",
      requiresChatJS: false,
      publication: researchCapability.publication,
      native: {
        layout: "agent",
        files: researchAgentFiles.map((file) => file.slice("agent/".length)),
        dependencies: ["eve", "zod"],
        fileSources: {
          "lib/research/delivery.ts":
            "src/tools/deep-research/agent/lib/research/delivery.native.ts",
        },
      },
      tools: [
        {
          ...singleTool("deep-research").tools[0],
          toolExport: researchCapability.tool,
          workflow: true,
          accounting: "none",
        },
      ],
    }),
  },
  registryDependencies: [
    "@chatjs/generated-files",
    "@chatjs/file-artifact-card",
  ],
  name: "deep-research",
  type: "registry:item",
};
export { researchAgentDirectories, researchAgentFiles, researchItem };
