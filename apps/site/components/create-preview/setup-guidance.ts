import { boardAgentIssue, validBoardModel } from "../create-board-agent";
import { managedBoardStorage } from "../create-interfaces";
import type { FactoryBoardBackend } from "../create-interfaces";
import { databaseChoices } from "../../../../packages/registry/infrastructure";
import type { ProjectHosting } from "../../../../packages/registry/infrastructure";
import { authProviderEnv } from "../../../../packages/registry/installation";
import type { InstallationSelection } from "../../../../packages/registry/installation";

// Presentation routing for the canonical installation resolver's messages.
// This does not validate selections or change the CLI installation contract.
export type SetupDestination =
  | "gateway"
  | "model"
  | "storage"
  | "sandbox"
  | "tools"
  | "plugins";
export type ConfigureSetup = (destination: SetupDestination) => void;
export const boardModelIssue = "Enter a model ID from the selected gateway.";

export const factorySetupIssues = (
  model: string,
  backend: FactoryBoardBackend,
  storageIssues: readonly string[],
  agent?: InstallationSelection["agent"]
) => [
  ...[boardAgentIssue(agent)].filter(
    (issue): issue is string => issue !== undefined
  ),
  ...(validBoardModel(model) ? [] : [boardModelIssue]),
  ...(backend === "postgres" ? storageIssues : []),
];

export const setupAction = (issue: string) => {
  if (issue === boardModelIssue) {
    return { destination: "model", label: "Edit model" } as const;
  }
  if (/sandbox|native Python|native processes/iu.test(issue)) {
    return {
      destination: "sandbox",
      label: "Configure sandbox",
    } as const;
  }
  if (/storage|public configuration/iu.test(issue)) {
    return { destination: "storage", label: "Configure storage" } as const;
  }
  if (/gateway/iu.test(issue)) {
    return { destination: "gateway", label: "Choose a gateway" } as const;
  }
  if (/plugin/iu.test(issue)) {
    return { destination: "plugins", label: "Review plugins" } as const;
  }
  return { destination: "tools", label: "Review tools" } as const;
};

export const setupActions = (issues: readonly string[]) => [
  ...new Map(
    issues.map((issue) => {
      const action = setupAction(issue);
      return [action.destination, action];
    })
  ).values(),
];
export type SetupRequirementGroup = Readonly<{
  title?: string;
  note?: string;
  variables?: readonly string[];
}>;

const databaseNotes = {
  chat: "PostgreSQL stores chat history and accounts. Local agent workflows share it by default.",
  managed: "PostgreSQL is required for ChatJS accounts.",
  postgres:
    "ChatJS and Board share one PostgreSQL database by default. Board uses its own schema.",
} as const;

export const databaseNote = (mode: "chat" | FactoryBoardBackend) =>
  mode === "postgres"
    ? `${databaseNotes.postgres} Set FACTORY_BOARD_DATABASE_URL only if you want a separate Board database.`
    : databaseNotes[mode];

export const databaseRequirement = (
  mode: "chat" | FactoryBoardBackend,
  database: ProjectHosting["database"] = "postgres"
) => ({
  title: `Database · ${databaseChoices[database].label}`,
  note: `${databaseNote(mode)} ${databaseChoices[database].note} Run bun run setup after setting the connection string.`,
  variables: ["DATABASE_URL"],
});

const factoryStorageNote = ({
  selection,
  title,
}: Readonly<{ selection: { source: string }; title: string }>) => {
  if (selection.source === "fs") {
    return "Mount a persistent private volume at CHATJS_FILES_DIR.";
  }
  if (selection.source !== "memory") {
    return `Configure private file storage with ${title} through the ChatJS Files SDK adapter.`;
  }
  return "Files are held in memory and disappear on restart. Use this for local development.";
};

export const factoryRequirements = (
  backend: FactoryBoardBackend,
  hosting: ProjectHosting | undefined,
  gateway: { title: string; requirements: readonly string[] },
  auth: NonNullable<InstallationSelection["auth"]>,
  storage: {
    selection: { source: string };
    title: string;
    requirements: readonly string[];
  }
): readonly SetupRequirementGroup[] => [
  { title: gateway.title, variables: gateway.requirements },
  databaseRequirement(backend, hosting?.database),
  {
    title: "File storage",
    ...(backend === "managed"
      ? { note: `${managedBoardStorage}.` }
      : {
          note: factoryStorageNote(storage),
          variables:
            storage.selection.source === "fs"
              ? ["CHATJS_FILES_DIR (optional)"]
              : storage.requirements,
        }),
  },
  {
    title: "App secrets",
    note: "Generate a different secret for each.",
    variables: ["AUTH_SECRET", "EVE_GATEWAY_SECRET"],
  },
  {
    title: "Run locally",
    note:
      hosting?.target === "self-hosted"
        ? "Use Node.js 24 or newer, Bun, Postgres, and Docker. Generate two different service secrets, then run bun run setup and bun run dev."
        : "Use Node.js 24 or newer and Bun. Generate a separate Board secret. Run bun run setup, then bun run dev. For a SQLite demo, set FACTORY_LOCAL_BOARD=1 and run bun run factory:seed to add sample data.",
    variables:
      hosting?.target === "self-hosted"
        ? ["FACTORY_BOARD_SECRET", "FACTORY_WORKER_SECRET"]
        : ["FACTORY_BOARD_SECRET"],
  },
  {
    title: "Account sign-in",
    note: "Set the owner’s verified email and a comma-separated list of invited member emails. Configure the sign-in providers you selected.",
    variables: [
      "FACTORY_OWNER_EMAIL",
      "FACTORY_MEMBER_EMAILS",
      ...auth.flatMap((provider) => authProviderEnv[provider]),
    ],
  },
  {
    title: "Hosted access",
    note:
      hosting?.target === "self-hosted"
        ? "Set your public HTTPS URL. Generate two distinct service secrets, then run bun run setup, bun run factory:build, and bun run start on a persistent host with Docker."
        : "Use your production URL and register it with your sign-in providers. If you enable Vercel Deployment Protection, enable Trusted Sources for worker callbacks.",
    variables:
      hosting?.target === "self-hosted"
        ? ["APP_URL", "FACTORY_BOARD_SECRET", "FACTORY_WORKER_SECRET"]
        : ["APP_URL"],
  },
  ...(hosting?.target === "self-hosted"
    ? [
        {
          title: "GitHub App (optional)",
          note: "Install your GitHub App on the repository, map it to a Board channel, and send signed events to /api/board/webhooks/github. See FACTORY.md in your app.",
          variables: [
            "FACTORY_GITHUB_APP_ID",
            "FACTORY_GITHUB_INSTALLATION_ID",
            "FACTORY_GITHUB_PRIVATE_KEY",
            "FACTORY_GITHUB_WEBHOOK_SECRET",
            "FACTORY_GITHUB_APP_SLUG",
          ],
        },
      ]
    : []),
];
