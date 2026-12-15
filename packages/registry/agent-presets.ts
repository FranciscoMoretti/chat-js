import type { InstallationSelection } from "./installation";
import { researchCapability } from "./report-capabilities";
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
    items: [...web, researchCapability.source],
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
  agent: {
    ...defaultAgentConfiguration,
    ...project.agent,
    defaultTools: false,
    disabledDefaultTools: undefined,
  },
  eve: [
    ...(project.eve ?? []).filter((item) => !managed.has(item)),
    // A manually installed app tool already supplies the capability. Leave
    // that choice intact when this preset is applied or replaced.
    ...agentPresets[id].items.filter(
      (item) =>
        !project.tools.some(
          (tool) => item === tool || item === `@chatjs/${tool}`
        )
    ),
  ],
});
