import { release as factoryRelease } from "../factory-scaffold/revision.generated.json";
import cliPackage from "../../../packages/cli/package.json";
import type { FactoryAgentDraft } from "./create-factory-agent";
import { encodeFactoryAgent } from "./create-factory-agent";
import type { InstallationSelection } from "../../../packages/registry/installation";
import { defaultAuthProviders } from "../../../packages/registry/installation";
import { createCatalog } from "../../../packages/registry/create-catalog";

export const appInterfaces = ["chat", "board"] as const;
export type AppInterface = (typeof appInterfaces)[number];

export const interfaceLabels = {
  chat: "Chat",
  board: "Board",
} as const;

export const factoryCliVersion = cliPackage.version;
export const factoryDirectory = "my-factory";
export const factoryBoardBackends = ["managed", "postgres"] as const;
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
const registryItems = [
  "appearance",
  "factory-board",
  "factory-worker",
  "factory-agent",
];

export const appearanceRegistryUrl = (origin: string) =>
  new URL("/create/appearance.json", origin).href;

export const factoryInstallation = (
  gateway: string,
  auth: NonNullable<InstallationSelection["auth"]> = defaultAuthProviders,
  storage?: InstallationSelection["storage"]
): InstallationSelection => ({
  gateway,
  auth,
  storage,
  plugins: ["search"],
  tools: [],
});

export const factorySetupArguments = ({
  origin,
  agent,
  backend,
}: Readonly<{
  origin: string;
  agent: Readonly<FactoryAgentDraft>;
  backend: FactoryBoardBackend;
}>) => {
  const encoded = encodeFactoryAgent(agent);
  return [
    ["cd", factoryDirectory],
    [
      "bunx",
      "--bun",
      "shadcn",
      "add",
      "--yes",
      "--overwrite",
      ...registryItems.map(
        (name) =>
          new URL(
            `/create/factory/registry/${factoryRelease}/${name}.json`,
            origin
          ).href
      ),
    ],
    [
      "bun",
      "scripts/install-factory.mts",
      "--board-backend",
      backend,
      ...(encoded === null ? [] : ["--agent", encoded]),
    ],
  ];
};
