import type { BoardAgentDraft } from "./create-board-agent";
import type { InstallationSelection } from "../../../packages/registry/installation";
import { defaultAuthProviders } from "../../../packages/registry/installation";
import { createCatalog } from "../../../packages/registry/create-catalog";

import { applications } from "../../../packages/registry/applications";

export { applicationIds as appInterfaces } from "../../../packages/registry/applications";
export type { ApplicationId as AppInterface } from "../../../packages/registry/applications";
export const interfaceLabel = (id: keyof typeof applications) =>
  applications[id].label;

export const factoryHostingOptions = applications.board.hostingOptions;
export type FactoryHosting = (typeof factoryHostingOptions)[number];
export const defaultFactoryHosting = "vercel";
export const factoryHostingChoices = {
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
  hosting = defaultFactoryHosting,
  agent,
  projectAgent,
  search = true,
}: Readonly<{
  gateway: string;
  auth?: NonNullable<InstallationSelection["auth"]>;
  storage?: InstallationSelection["storage"];
  backend?: FactoryBoardBackend;
  hosting?: (typeof factoryHostingOptions)[number];
  agent?: BoardAgentDraft;
  projectAgent?: InstallationSelection["agent"];
  search?: boolean;
}>): InstallationSelection => ({
  app: {
    kind: "board",
    backend,
    ...(hosting !== "vercel" && { hosting }),
  },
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
  plugins: search ? ["board-search"] : [],
  tools: [],
});
