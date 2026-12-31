import { resolveInfrastructure } from "./infrastructure";
import { applicationForTarget } from "./project-configuration";
import type { InstallationSelection } from "./installation";

export const setupPresets = [
  {
    label: "Vercel",
    target: "vercel",
    database: "neon",
    storage: "vercel-blob",
    workflows: null,
    description: {
      web: "Vercel Workflows, Neon Postgres and Vercel Blob.",
      managedBackend:
        "Managed backend with included storage and Neon Postgres for accounts.",
      worker: "Run workflows on Vercel without a separate database.",
    },
  },
  {
    label: "Self-hosted",
    target: "self-hosted",
    database: "postgres",
    storage: "fs",
    workflows: "postgres",
    description: {
      web: "Run on your server with PostgreSQL and a private disk for files.",
      worker: "Run on your server with PostgreSQL for durable workflows.",
    },
  },
  {
    label: "Local development",
    target: "self-hosted",
    database: "postgres",
    storage: "memory",
    workflows: "local",
    description: {
      web: "Use PostgreSQL and temporary files that clear on restart.",
      worker: "Save workflows to local disk without a database.",
    },
  },
] as const;
export type SetupPreset = (typeof setupPresets)[number];

export const applySetupPreset = (
  project: InstallationSelection,
  preset: SetupPreset
): InstallationSelection => {
  const { target, database, workflows, storage } = preset;
  const app = {
    ...project.app,
    ...applicationForTarget(project.app?.kind ?? "chat", { target }),
  };
  const plan = resolveInfrastructure({ app, hosting: { target } });
  if (!plan.web) {
    return {
      ...project,
      hosting: {
        target,
        database: workflows === "postgres" ? database : undefined,
        workflows: workflows ?? undefined,
      },
    };
  }
  return {
    ...project,
    app,
    hosting: { target, database: plan.database ? database : undefined },
    storage:
      plan.storage === undefined ? undefined : { source: storage, options: {} },
  };
};
