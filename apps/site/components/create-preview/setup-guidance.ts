import { factoryBoardBackendChoices } from "../create-interfaces";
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

export const factoryRequirements = (
  backend: FactoryBoardBackend,
  gateway: { title: string; requirements: readonly string[] },
  auth: NonNullable<InstallationSelection["auth"]>
): readonly SetupRequirementGroup[] => [
  { title: gateway.title, variables: gateway.requirements },
  {
    title: "App database",
    note: "Use a Postgres connection for ChatJS and local agent workflows.",
    variables: ["DATABASE_URL"],
  },
  ...(backend === "postgres"
    ? [
        {
          title: "Board storage",
          note: "Use a separate pooled Postgres connection for Board data and a private Blob store for attachments. The database role must be able to create tables.",
          variables: factoryBoardBackendChoices.postgres.requirements,
        },
      ]
    : []),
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
    note: "Configure the OAuth providers you selected. Board uses the signed-in account for posts.",
    variables: auth.flatMap((provider) => authProviderEnv[provider]),
  },
  {
    title: "Hosted access",
    note: "Use your protected production URL as APP_URL and register it with your OAuth providers. Enable Vercel Deployment Protection for that URL and Trusted Sources for the agent’s callbacks.",
    variables: ["APP_URL"],
  },
];
