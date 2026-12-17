import type { InstallationSelection } from "./installation";
import { defaultAgentConfiguration } from "./agent-configuration";
import { applications } from "./applications";
import { agentPresets } from "./agent-presets";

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
