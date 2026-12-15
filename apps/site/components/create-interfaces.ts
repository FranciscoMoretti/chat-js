import type { ProjectHosting } from "../../../packages/registry/infrastructure";
import type { BoardAgentDraft } from "./create-board-agent";
import type { InstallationSelection } from "../../../packages/registry/installation";
import { defaultAuthProviders } from "../../../packages/registry/installation";
import { createCatalog } from "../../../packages/registry/create-catalog";

import { applications } from "../../../packages/registry/applications";

export const interfaceLabel = (id: keyof typeof applications) =>
  applications[id].label;

export type { HostingTarget } from "../../../packages/registry/infrastructure";
export const hostingChoices = {
  vercel: {
    label: "Vercel",
    caption: "Managed deployment",
    icon: "setup/vercel",
  },
  "self-hosted": {
    label: "Self-hosted",
    caption: "Your Node server",
    icon: "monitor",
  },
} as const;

export const factoryBoardBackends = applications.board.backends;
export type FactoryBoardBackend = (typeof factoryBoardBackends)[number];
export const defaultFactoryBoardBackend =
  "managed" satisfies FactoryBoardBackend;
export const factoryBoardBackendChoices = {
  managed: {
    label: "Vercel-managed",
    caption: "Team Board",
    icon: "setup/vercel",
    description:
      "Vercel stores Board conversations and tasks and runs scheduled work.",
  },
  postgres: {
    label: "Bring your own Postgres",
    caption: "Your database",
    icon: "database",
    description: "On Vercel, Queues handles Board schedules and retries.",
  },
} as const satisfies Readonly<
  Record<
    FactoryBoardBackend,
    {
      label: string;
      caption: string;
      icon: "setup/vercel" | "database";
      description: string;
    }
  >
>;
export const managedBoardStorage = "Included with Vercel Board";
export const defaultFactoryGateway = createCatalog.gateway.defaultValue;

export const boardInstallation = ({
  gateway,
  auth = defaultAuthProviders,
  storage,
  backend = defaultFactoryBoardBackend,
  hosting,
  agent,
  projectAgent,
  plugins = applications.board.plugins.defaults,
}: Readonly<{
  gateway: string;
  auth?: NonNullable<InstallationSelection["auth"]>;
  storage?: InstallationSelection["storage"];
  backend?: FactoryBoardBackend;
  hosting?: ProjectHosting;
  agent?: BoardAgentDraft;
  projectAgent?: InstallationSelection["agent"];
  plugins?: readonly string[];
}>): InstallationSelection => ({
  app: {
    kind: "board",
    backend,
  },
  hosting,
  ...(agent && {
    agent: {
      model: agent.model,
      reasoning: agent.reasoning,
      defaultTools: false,
      approval: projectAgent?.approval ?? "never",
      ...(projectAgent?.limits && { limits: projectAgent.limits }),
      ...(projectAgent?.compaction && { compaction: projectAgent.compaction }),
    },
    eve: agent.capabilities,
  }),
  gateway,
  auth,
  storage,
  plugins: [...plugins],
  tools: [],
});
