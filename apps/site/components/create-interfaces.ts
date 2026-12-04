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

export const factoryPluginIds = [
  "search",
  "image-viewer",
  "video-viewer",
  "spreadsheet-viewer",
] as const;
export const defaultFactoryPlugins = {
  search: true,
  "image-viewer": true,
  "video-viewer": false,
  "spreadsheet-viewer": false,
} as const satisfies FactoryOptions;
export type FactoryPluginId = (typeof factoryPluginIds)[number];
export type FactoryOptions = Readonly<Record<FactoryPluginId, boolean>>;
export const factoryPluginParams = {
  search: "boardSearch",
  "image-viewer": "boardImages",
  "video-viewer": "boardVideo",
  "spreadsheet-viewer": "boardSpreadsheets",
} as const satisfies Record<FactoryPluginId, string>;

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
      "Use your Vercel team’s Board. Vercel stores messages and files and runs scheduled work.",
    requirements: [],
  },
  postgres: {
    label: "Bring your own Postgres",
    caption: "Your database",
    icon: "database",
    description:
      "Store Board messages and tasks in your Postgres database. Private Vercel Blob stores attachments and Vercel Queues runs schedules and retries on deployments.",
    requirements: [
      "FACTORY_BOARD_DATABASE_URL",
      "BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID with VERCEL_OIDC_TOKEN",
    ],
  },
} as const satisfies Readonly<
  Record<
    FactoryBoardBackend,
    {
      label: string;
      caption: string;
      icon: "setup/vercel" | "database";
      description: string;
      requirements: readonly string[];
    }
  >
>;
export const defaultFactoryGateway = createCatalog.gateway.defaultValue;
const registryItems = [
  "factory-shared-ui",
  "factory-board",
  "factory-worker",
  "factory-agent",
];

export const appearanceRegistryUrl = (origin: string) =>
  new URL("/create/appearance.json", origin).href;

export const factoryInstallation = (
  gateway: string,
  auth: NonNullable<InstallationSelection["auth"]> = defaultAuthProviders
): InstallationSelection => ({
  gateway,
  auth,
  plugins: ["search"],
  tools: [],
});

export const factorySetupArguments = ({
  origin,
  options,
  agent,
  fonts,
  backend,
}: Readonly<{
  origin: string;
  options: Readonly<FactoryOptions>;
  agent: Readonly<FactoryAgentDraft>;
  fonts: Readonly<{ body?: string; heading?: string }>;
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
      appearanceRegistryUrl(origin),
      ...registryItems.map(
        (name) => new URL(`/create/factory/${name}.json`, origin).href
      ),
    ],
    [
      "bun",
      "scripts/install-factory.mts",
      "--board-backend",
      backend,
      ...factoryPluginIds
        .filter((id) => options[id] !== defaultFactoryPlugins[id])
        .map((id) => `--${options[id] ? "" : "no-"}${id}`),
      "--fonts",
      JSON.stringify(fonts),
      ...(encoded === null ? [] : ["--agent", encoded]),
    ],
  ];
};
