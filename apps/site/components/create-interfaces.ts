import type { FactoryAgentDraft } from "./create-factory-agent";
import { boardBackends } from "../../../packages/registry/board-app-selection";
import type { BoardAppSelection } from "../../../packages/registry/board-app-selection";
import { appKinds } from "../../../packages/registry/app-kind";
import type { InstallationSelection } from "../../../packages/registry/installation";
import { defaultAuthProviders } from "../../../packages/registry/installation";
import { createCatalog } from "../../../packages/registry/create-catalog";

export const appInterfaces = appKinds;
export type AppInterface = (typeof appInterfaces)[number];

export const interfaceLabels = {
  chat: "Chat",
  board: "Board",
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
  agent,
  search = true,
}: Readonly<{
  gateway: string;
  auth?: NonNullable<InstallationSelection["auth"]>;
  storage?: InstallationSelection["storage"];
  backend?: FactoryBoardBackend;
  agent?: FactoryAgentDraft;
  search?: boolean;
}>): InstallationSelection & { app: BoardAppSelection } => ({
  app: { kind: "board", backend, agent },
  gateway,
  auth,
  storage,
  plugins: search ? ["board-search"] : [],
  tools: [],
});
