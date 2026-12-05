import { validFactoryModel } from "../create-factory-agent";
import { managedBoardStorage } from "../create-interfaces";
import type { FactoryBoardBackend } from "../create-interfaces";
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
export type ConfigureSetup = (destination?: SetupDestination) => void;
export const factoryModelIssue = "Enter a model ID from the selected gateway.";

export const factorySetupIssues = (
  model: string,
  backend: FactoryBoardBackend,
  storageIssues: readonly string[]
) => [
  ...(validFactoryModel(model) ? [] : [factoryModelIssue]),
  ...(backend === "postgres" ? storageIssues : []),
];

export const setupAction = (issue: string) => {
  if (issue === factoryModelIssue) {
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

export const databaseRequirement = (mode: "chat" | FactoryBoardBackend) => ({
  title: "Database",
  note:
    mode === "postgres"
      ? `${databaseNotes.postgres} Set FACTORY_BOARD_DATABASE_URL only if you want a separate Board database.`
      : databaseNotes[mode],
  variables: ["DATABASE_URL"],
});

export const factoryRequirements = (
  backend: FactoryBoardBackend,
  gateway: { title: string; requirements: readonly string[] },
  auth: NonNullable<InstallationSelection["auth"]>,
  storage: {
    selection: { source: string };
    title: string;
    requirements: readonly string[];
  }
): readonly SetupRequirementGroup[] => [
  { title: gateway.title, variables: gateway.requirements },
  databaseRequirement(backend),
  {
    title: "File storage",
    ...(backend === "managed"
      ? { note: `${managedBoardStorage}.` }
      : {
          note:
            storage.selection.source === "memory"
              ? "Files are held in memory and disappear on restart. Use this for local development."
              : `Configure private file storage with ${storage.title} through the ChatJS Files SDK adapter.`,
          variables: storage.requirements,
        }),
  },
  {
    title: "App secrets",
    note: "Generate a different secret for each.",
    variables: ["AUTH_SECRET", "EVE_GATEWAY_SECRET"],
  },
  {
    title: "Run locally",
    note: "Use Node.js 24 or newer and Bun. Generate a separate Board secret. Run bun run setup, then bun run dev. For a SQLite demo, set FACTORY_LOCAL_BOARD=1 and run bun run factory:seed to add sample data.",
    variables: ["FACTORY_BOARD_SECRET"],
  },
  {
    title: "Account sign-in",
    note: "Board uses the same ChatJS account and session. Configure the OAuth providers you selected for the app.",
    variables: auth.flatMap((provider) => authProviderEnv[provider]),
  },
  {
    title: "Hosted access",
    note: "The generated starter requires Vercel Deployment Protection for hosted Board access. Use that protected URL as APP_URL, register it with your OAuth providers, and enable Trusted Sources for the agent’s callbacks.",
    variables: ["APP_URL"],
  },
];
