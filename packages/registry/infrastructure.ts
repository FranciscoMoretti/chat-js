import type { PluginDefinition } from "./metadata";
import { channelNeedsRedis } from "./project-channels";
import { z } from "zod";
import { applications } from "./applications";
import type { appSelectionSchema } from "./applications";

export const hostingTargets = ["vercel", "self-hosted"] as const;
export type HostingTarget = (typeof hostingTargets)[number];
export const databaseProviders = [
  "postgres",
  "neon",
  "supabase",
  "railway",
] as const;
export const databaseChoices = {
  postgres: {
    label: "Bring your own",
    note: "Use a PostgreSQL connection with permission to run migrations.",
  },
  neon: {
    label: "Neon",
    note: "Copy the direct connection string from the Neon Connect dialog. Use an unpooled connection for migrations and workflows.",
  },
  supabase: {
    label: "Supabase",
    note: "Use the direct connection or the session pooler from Connect. Transaction pooling cannot run the workflow worker.",
  },
  railway: {
    label: "Railway",
    note: "Reference the Postgres service's DATABASE_URL over the private network. Use its public connection for a local client.",
  },
} as const;
export const hostingSchema = z.strictObject({
  target: z.enum(hostingTargets),
  database: z.enum(databaseProviders).optional(),
  workflows: z.enum(["local", "postgres"]).optional(),
});
export type ProjectHosting = z.infer<typeof hostingSchema>;

// Consumers declare their needs. A target supplies defaults without changing
// a compatible explicit provider or adding a web server to a native worker.
type App = z.infer<typeof appSelectionSchema>;
export const sandboxIssue = (app: App) => {
  const host = applications[app.kind];
  return host.infrastructure.sandbox
    ? undefined
    : `${host.label} does not support a selectable sandbox.`;
};

const servicesFor = (app: App) => {
  const { infrastructure } = applications[app.kind];
  const managed =
    "managedBackend" in infrastructure &&
    "backend" in app &&
    app.backend === infrastructure.managedBackend.name
      ? infrastructure.managedBackend
      : undefined;
  return {
    ...infrastructure,
    managed,
    selectableWorkflows:
      "selectableWorkflows" in infrastructure &&
      infrastructure.selectableWorkflows,
  };
};
const fileStorage = (source: string | undefined, selfHosted: boolean) => {
  if (source === "fs-storage" || source === "@chatjs/fs-storage") {
    return "fs";
  }
  if (source === "memory-storage" || source === "@chatjs/memory-storage") {
    return "memory";
  }
  return source ?? (selfHosted ? "fs" : "memory");
};
const validateServices = (
  services: ReturnType<typeof servicesFor>,
  provider: string,
  selfHosted: boolean,
  needsDatabase: boolean,
  hosting?: ProjectHosting
) => {
  const issues: string[] = [];
  if (services.managed) {
    if (selfHosted) {
      issues.push(services.managed.targetIssue);
    } else if (provider !== "memory") {
      issues.push(services.managed.storageIssue);
    }
  }
  if (!services.managed && provider === "fs" && !selfHosted) {
    issues.push("Private disk requires self-hosted infrastructure.");
  }
  if (hosting?.database && !needsDatabase) {
    issues.push("Choose PostgreSQL workflows before selecting a database.");
  }
  const canChooseWorkflows = services.selectableWorkflows && selfHosted;
  if (hosting?.workflows && !canChooseWorkflows) {
    issues.push(
      "Only a self-hosted standalone agent can select its workflow backend."
    );
  }
  return { issues, canChooseWorkflows };
};

export type AppPlugins = readonly Pick<PluginDefinition, "requiresGateway">[];
const workerServices = (
  app: App,
  plugins: AppPlugins,
  selectableWorkflows: boolean,
  selfHosted: boolean,
  hosting?: ProjectHosting,
  channels?: readonly string[]
) => {
  if (app.kind !== "none" && app.connectAgent) {
    const board = app.kind === "board";
    return {
      channelOnly: board,
      appGateway: plugins.some((plugin) => plugin.requiresGateway === true),
      appSecrets: board
        ? ["AUTH_SECRET", "BOARD_SECRET", "BOARD_WORKER_SECRET"]
        : ["AUTH_SECRET", "EVE_GATEWAY_SECRET"],
      workflows: "external",
      redis: false,
    } as const;
  }
  const localWorkflows = selectableWorkflows
    ? (hosting?.workflows ?? "local")
    : "postgres";
  const workflows = selfHosted ? localWorkflows : "vercel";
  return {
    channelOnly: false,
    appGateway: applications[app.kind].web,
    appSecrets: ["AUTH_SECRET", "EVE_GATEWAY_SECRET"],
    workflows,
    redis: channelNeedsRedis(channels),
  } as const;
};

export const resolveInfrastructure = (
  selection: {
    readonly app?: z.infer<typeof appSelectionSchema>;
    readonly hosting?: ProjectHosting;
    readonly storage?: { readonly source: string };
    readonly channels?: readonly string[];
  },
  plugins: AppPlugins = []
) => {
  const app = selection.app ?? { kind: "chat" };
  const services = servicesFor(app);
  const { hosting } = selection;
  const target = hosting?.target ?? "vercel";
  const selfHosted = target === "self-hosted";
  const worker = workerServices(
    app,
    plugins,
    services.selectableWorkflows,
    selfHosted,
    hosting,
    selection.channels
  );
  const { workflows } = worker;
  const needsDatabase = services.database || workflows === "postgres";
  const provider = fileStorage(selection.storage?.source, selfHosted);
  const storage = services.files && !services.managed ? provider : undefined;
  const { issues, canChooseWorkflows } = validateServices(
    services,
    provider,
    selfHosted,
    needsDatabase,
    hosting
  );
  return {
    app,
    target,
    ...worker,
    selfHosted,
    canChooseWorkflows,
    backend: "backend" in app ? app.backend : undefined,
    includedStorage: services.managed?.storageLabel,
    backendLabel: `${applications[app.kind].label} backend`,
    backendChoices:
      "managedBackend" in services && "backend" in app
        ? applications[app.kind].selection.shape.backend
            .unwrap()
            .options.map((value) => ({
              value,
              ...services.managedBackend.choices[value],
              managed: value === services.managedBackend.name,
              disabled:
                selfHosted && value !== services.managedBackend.selfHosted,
            }))
        : [],
    storage,
    issues,
    database: needsDatabase ? (hosting?.database ?? "postgres") : undefined,
    sandbox: services.sandbox,
    web: applications[app.kind].web,
  } as const;
};
