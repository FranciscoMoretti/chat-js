import type { ApplicationId } from "../../../packages/registry/applications";
import type { ProjectHosting } from "../../../packages/registry/infrastructure";
import { withHostingTarget } from "../../../packages/registry/infrastructure";
import type { InstallationSelection } from "../../../packages/registry/installation";

export const setupPresets = [
  {
    label: "Vercel",
    target: "vercel",
    database: "neon",
    storage: "vercel-blob",
    backend: "managed",
    workflows: null,
    description: {
      chat: "Vercel Workflows, Neon Postgres and Vercel Blob.",
      board:
        "Managed Board with included storage and Neon Postgres for accounts.",
      none: "Run workflows on Vercel without a separate database.",
    },
  },
  {
    label: "Self-hosted",
    target: "self-hosted",
    database: "postgres",
    storage: "fs",
    backend: "postgres",
    workflows: "postgres",
    description: {
      chat: "Run on your server with PostgreSQL and a private disk for files.",
      board:
        "Run Board on your server with PostgreSQL and a private disk for files.",
      none: "Run on your server with PostgreSQL for durable workflows.",
    },
  },
  {
    label: "Local development",
    target: "self-hosted",
    database: "postgres",
    storage: "memory",
    backend: "postgres",
    workflows: "local",
    description: {
      chat: "Use PostgreSQL and temporary files that clear on restart.",
      board:
        "Use PostgreSQL for Board and temporary files that clear on restart.",
      none: "Save workflows to local disk without a database.",
    },
  },
] as const;
export type SetupPreset = (typeof setupPresets)[number];

// A web draft may keep its database while the worker uses a local world.
// Only the settings consumed by the active target belong in its exported preset.
export const nativeHosting = (
  installation: InstallationSelection | null,
  workflows: ProjectHosting["workflows"] | null
): ProjectHosting | undefined => {
  const hosting = installation?.hosting;
  if (!hosting || installation?.app?.kind === "none") {
    return hosting;
  }
  if (hosting.target === "vercel") {
    return { target: "vercel" };
  }
  return {
    target: hosting.target,
    workflows: workflows ?? "local",
    database: workflows === "postgres" ? hosting.database : undefined,
  };
};

// Create can show the standalone worker over a web draft or a native selection.
// Update the draft and its URL controls together, without exporting a preset ID.
export const setupPresetChanges = (
  project: InstallationSelection,
  ui: ApplicationId,
  preset: SetupPreset
) => {
  const { target, database, storage, backend, workflows } = preset;
  const draft = withHostingTarget(project, target);
  if (ui === "none") {
    const native = draft.app?.kind === "none";
    const webDatabase = native ? undefined : draft.hosting?.database;
    const hosting = {
      target,
      database: workflows === "postgres" ? database : webDatabase,
      ...(native && workflows && { workflows }),
    };
    return {
      selection: { ...draft, hosting },
      changes: { workerWorkflows: native ? null : workflows },
    };
  }
  return {
    selection: {
      ...draft,
      hosting: { target, database },
      ...(draft.app?.kind === "board" && { app: { ...draft.app, backend } }),
      storage:
        draft.app?.kind === "board" && backend === "managed"
          ? undefined
          : { source: storage, options: {} },
    },
    changes: ui === "board" ? { boardBackend: backend } : {},
  };
};
