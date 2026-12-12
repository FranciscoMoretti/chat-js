import type { InstallationSelection } from "./installation";
import { defaultAgentConfiguration } from "./agent-configuration";

export const agentPresetIds = ["general", "coding", "research"] as const;
export type AgentPresetId = (typeof agentPresetIds)[number];

const web = ["tool/web_fetch", "tool/web_search"];
export const agentPresets = {
  general: {
    label: "General purpose",
    description: "Fetch pages and search the web.",
    items: web,
  },
  coding: {
    label: "Coding",
    description: "Read, edit and review code in a sandbox.",
    items: [
      ...web,
      "tool/bash",
      "tool/edit_file",
      "tool/read_file",
      "tool/write_file",
      "tool/grep",
      "tool/glob",
      "instructions/coding",
      "skill/code-review",
    ],
  },
  research: {
    label: "Research",
    description: "Search sources and write cited reports.",
    items: [...web, "@chatjs/deep-research"],
  },
} satisfies Record<
  AgentPresetId,
  { label: string; description: string; items: string[] }
>;

const managed = new Set(agentPresetIds.flatMap((id) => agentPresets[id].items));

// Presets expand once. Edits, sharing and replay only use ordinary EVE choices.
export const applyAgentPreset = (
  project: InstallationSelection,
  id: AgentPresetId
): InstallationSelection => ({
  ...project,
  // Research has both a Chat tool and a portable EVE distribution. Install it once.
  tools:
    id === "research"
      ? project.tools.filter(
          (tool) => tool !== "deep-research" && tool !== "@chatjs/deep-research"
        )
      : project.tools,
  agent: {
    ...defaultAgentConfiguration,
    ...project.agent,
    defaultTools: false,
    disabledDefaultTools: undefined,
  },
  eve: [
    ...(project.eve ?? []).filter((item) => !managed.has(item)),
    ...agentPresets[id].items,
  ],
});
