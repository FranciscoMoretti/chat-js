import type { InstallationSelection } from "./installation";
import { defaultAgentConfiguration } from "./agent-configuration";
import { applications } from "./applications";
import { applyAgentPreset, agentPresets } from "./agent-presets";

export const factoryProject = {
  app: applications.board.selection.parse({ kind: "board" }),
  gateway: "vercel",
  plugins: [...applications.board.plugins.defaults],
  tools: [],
  agent: {
    ...defaultAgentConfiguration,
    defaultTools: false,
    model: "anthropic/claude-opus-5.5",
  },
  eve: [
    ...agentPresets.coding.items,
    "extension/agent-browser",
    "tool/narrate",
    "instrumentation/otel",
    "skill/add-service",
    "skill/board",
    "skill/check-ins",
    "skill/feedback",
    "skill/onboard-repo",
    "skill/open-pr",
    "skill/pr-lifecycle",
    "skill/reproduce-bug",
    "skill/review-pr",
    "skill/try-it",
    "skill/ui-demo",
    "integration/board-github",
    "integration/board-repository",
    "instructions/board-workflow",
  ],
} satisfies InstallationSelection;

export const applyFactoryTemplate = (
  selection: InstallationSelection
): InstallationSelection => {
  const project = applyAgentPreset(selection, "coding");
  return {
    ...project,
    plugins: [...factoryProject.plugins],
    agent: {
      ...defaultAgentConfiguration,
      ...project.agent,
      model:
        project.agent?.model ??
        (selection.gateway === factoryProject.gateway
          ? factoryProject.agent.model
          : undefined),
    },
    eve: [...new Set([...factoryProject.eve, ...(project.eve ?? [])])],
  };
};
