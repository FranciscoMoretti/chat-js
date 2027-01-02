import { restrictedAccessIssue } from "../create-model";
import { modelIdIssue } from "../../../../packages/registry/agent-configuration";

import { databaseChoices } from "../../../../packages/registry/infrastructure";
import type { resolveInfrastructure } from "../../../../packages/registry/infrastructure";
import {
  authEnvRequirements,
  defaultAuthProviders,
} from "../../../../packages/registry/installation";
import type { SetupRequirement } from "../../../../packages/registry/define-application";
import type { resolveInstallationSelection } from "../../../../packages/registry/installation-catalog";

// Presentation routing for the canonical installation resolver's messages.
// This does not validate selections or change the CLI installation contract.
export type SetupDestination =
  | "authentication"
  | "gateway"
  | "model"
  | "storage"
  | "sandbox"
  | "tools"
  | "plugins";
export type ConfigureSetup = (destination: SetupDestination) => void;

export const setupAction = (issue: string) => {
  if (issue === restrictedAccessIssue) {
    return {
      destination: "authentication",
      label: "Review authentication",
    } as const;
  }
  if (issue === modelIdIssue) {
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

type Plan = ReturnType<typeof resolveInfrastructure>;
export const workflowLabels = {
  external: "Connected agent",
  local: "Local disk",
  postgres: "PostgreSQL",
  vercel: "Vercel",
};

export const databaseNote = (plan: Plan) =>
  plan.backendChoices.find((choice) => choice.value === plan.backend)
    ?.databaseNote ??
  (plan.workflows === "external"
    ? "PostgreSQL stores Chat data and accounts. The worker manages its own workflows."
    : "PostgreSQL stores application data and accounts. Local agent workflows share it by default.");

const databaseRequirement = (plan: Plan) => ({
  title: `Database · ${databaseChoices[plan.database ?? "postgres"].label}`,
  note: `${databaseNote(plan)} ${databaseChoices[plan.database ?? "postgres"].note} Run bun run setup after setting the connection string.`,
  variables: ["DATABASE_URL"],
});

const storageNote = (plan: Plan, title: string) => {
  if (plan.includedStorage) {
    return `${plan.includedStorage}.`;
  }
  if (plan.storage === "fs") {
    return "Mount a persistent private volume at CHATJS_FILES_DIR.";
  }
  if (plan.storage === "memory") {
    return "Files are held in memory and disappear on restart. Use this for local development.";
  }
  return `Configure private file storage with ${title} through the ChatJS Files SDK adapter.`;
};

type Resolution = ReturnType<typeof resolveInstallationSelection>;
const variablesFor = (items: Resolution["items"]) => [
  ...new Set(
    items.flatMap(
      (item) =>
        item.definition?.envRequirements?.map((requirement) =>
          requirement.options.map((option) => option.join(" + ")).join(" or ")
        ) ?? []
    )
  ),
];

export const setupRequirements = ({
  infrastructure: plan,
  descriptor,
  items,
  selection,
}: Resolution): SetupRequirement[] => {
  const { guidance } = descriptor;
  const storage = items.filter((item) => item.definition?.kind === "storage");
  const providers = items.filter((item) =>
    plan.workflows === "external"
      ? item.definition?.kind === "plugin" ||
        (plan.appGateway && item.definition?.kind === "gateway")
      : item.definition?.kind !== "storage"
  );
  const auth = selection.auth ?? defaultAuthProviders;
  const variables = variablesFor(providers);
  const requirements: SetupRequirement[] = [];
  if (plan.database) {
    requirements.push(databaseRequirement(plan));
  }
  if (plan.includedStorage || plan.storage !== undefined) {
    requirements.push({
      title: "File storage",
      note: storageNote(plan, storage[0]?.title ?? "the selected provider"),
      variables:
        plan.storage === "fs"
          ? ["CHATJS_FILES_DIR (optional)"]
          : variablesFor(storage),
    });
  }
  requirements.push(
    { title: "App secrets", variables: [...plan.appSecrets] },
    {
      title: "Account sign-in",
      note: guidance?.account?.note,
      variables: [
        ...(guidance?.account?.variables ?? []),
        ...auth.flatMap((id) => authEnvRequirements[id].options.flat()),
      ],
    }
  );
  if (selection.restrictAccess === true) {
    requirements.push({
      title: "Restricted access",
      note: "Enter exact domains or individual addresses, separated by commas. Keep these lists on the server. AUTH_BLOCKED_EMAILS overrides both lists.",
      variables: ["AUTH_ALLOWED_DOMAINS or AUTH_ALLOWED_EMAILS"],
    });
  }
  if (variables.length) {
    requirements.push({ title: "Provider credentials", variables });
  }
  if (plan.channelOnly) {
    requirements.push({
      title: "Connected Board worker",
      note: "Set BOARD_APP_ORIGIN on the worker to this app’s origin. Share only BOARD_WORKER_SECRET. Run bun run setup and bun run eve:check with demo mode off.",
      variables: ["APP_URL", "EVE_INTERNAL_ORIGIN"],
    });
    return requirements;
  }
  if (plan.workflows === "external") {
    requirements.push({
      title: "Connected Chat worker",
      note: "Set CHAT_APP_ORIGIN and run workflow setup on the worker. Share EVE_GATEWAY_SECRET with Chat and run bun run eve:check to verify the connection.",
      variables: ["APP_URL", "EVE_INTERNAL_ORIGIN"],
    });
    return requirements;
  }
  requirements.push(...(guidance?.deployment?.(plan.selfHosted) ?? []));
  return requirements;
};
