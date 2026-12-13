import type { InstallationSelection } from "./installation";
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
const workflowStorage = (web: boolean, hosting?: ProjectHosting) => {
  if (hosting?.target !== "self-hosted") {
    return "vercel";
  }
  return web ? "postgres" : (hosting.workflows ?? "local");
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
const infrastructureIssues = (
  board: string | undefined,
  storage: string,
  web: boolean,
  needsDatabase: boolean,
  hosting?: ProjectHosting
) => {
  const selfHosted = hosting?.target === "self-hosted";
  const issues: string[] = [];
  if (board === "managed" && selfHosted) {
    issues.push("Select Postgres for self-hosted Board.");
  }
  if (board === "managed" && storage !== "memory" && !selfHosted) {
    issues.push(
      "Managed Board includes file storage. Select the Postgres backend for a separate provider."
    );
  }
  if (storage === "fs" && !selfHosted && board !== "managed") {
    issues.push("Private disk requires self-hosted infrastructure.");
  }
  if (hosting?.database && !needsDatabase) {
    issues.push("Choose PostgreSQL workflows before selecting a database.");
  }
  if (hosting?.workflows && (web || !selfHosted)) {
    issues.push(
      "Only a self-hosted standalone agent can select its workflow backend."
    );
  }
  return issues;
};

export const resolveInfrastructure = (selection: {
  readonly app?: z.infer<typeof appSelectionSchema>;
  readonly hosting?: ProjectHosting;
  readonly storage?: { readonly source: string };
  readonly channels?: readonly string[];
}) => {
  const app = selection.app ?? { kind: "chat" };
  const descriptor = applications[app.kind];
  const target = selection.hosting?.target ?? "vercel";
  const selfHosted = target === "self-hosted";
  const board = app.kind === "board" ? app.backend : undefined;
  const workflows = workflowStorage(descriptor.web, selection.hosting);
  const needsDatabase =
    descriptor.infrastructure.database || workflows === "postgres";
  const files = descriptor.infrastructure.files && board !== "managed";
  const provider = fileStorage(selection.storage?.source, selfHosted);
  const storage = files ? provider : undefined;
  const issues = infrastructureIssues(
    board,
    provider,
    descriptor.web,
    needsDatabase,
    selection.hosting
  );
  return {
    target,
    selfHosted,
    workflows,
    board,
    storage,
    issues,
    database: needsDatabase
      ? (selection.hosting?.database ?? "postgres")
      : undefined,
    sandbox: descriptor.infrastructure.sandbox,
    redis: selection.channels?.includes("whatsapp") ?? false,
    web: descriptor.web,
  } as const;
};
export const withHostingTarget = (
  selection: InstallationSelection,
  target: HostingTarget
): InstallationSelection => {
  if (selection.hosting?.target === target) {
    return selection;
  }
  const { app } = selection;
  const selfHosted = target === "self-hosted";
  const standalone = app?.kind === "none";
  const storage = selection.storage?.source;
  const reset = selfHosted
    ? storage === undefined || storage === "vercel-blob"
    : fileStorage(storage, false) === "fs";
  return {
    ...selection,
    app:
      app?.kind === "board" && selfHosted
        ? { ...app, backend: "postgres" }
        : app,
    hosting: {
      target,
      ...(!standalone &&
        selection.hosting?.database && {
          database: selection.hosting.database,
        }),
    },
    ...(reset &&
      !standalone && {
        storage: { source: selfHosted ? "fs" : "vercel-blob", options: {} },
      }),
  };
};
