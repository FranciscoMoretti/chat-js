import type { FactoryAgentDraft } from "./create-factory-agent";
import {
  boardBackends,
  boardHostingOptions,
} from "../../../packages/registry/board-app-selection";
import type { InstallationSelection } from "../../../packages/registry/installation";
import { defaultAuthProviders } from "../../../packages/registry/installation";
import { createCatalog } from "../../../packages/registry/create-catalog";

export const appInterfaces = ["chat", "board", "none"] as const;
export type AppInterface = (typeof appInterfaces)[number];

export const interfaceLabels = {
  chat: "Chat",
  board: "Board",
  none: "Agent only",
} as const;

export const factoryHostingOptions = boardHostingOptions;
export type { BoardHosting as FactoryHosting } from "../../../packages/registry/board-app-selection";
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

export const factoryBoardBackends = boardBackends;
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

export const factoryInstallation = ({
  gateway,
  auth = defaultAuthProviders,
  storage,
  backend = defaultFactoryBoardBackend,
  hosting = defaultFactoryHosting,
  agent,
  search = true,
}: Readonly<{
  gateway: string;
  auth?: NonNullable<InstallationSelection["auth"]>;
  storage?: InstallationSelection["storage"];
  backend?: FactoryBoardBackend;
  hosting?: (typeof factoryHostingOptions)[number];
  agent?: FactoryAgentDraft;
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
      approval: "never",
    },
    eve: agent.capabilities,
  }),
  gateway,
  auth,
  storage,
  plugins: search ? ["board-search"] : [],
  tools: [],
});
