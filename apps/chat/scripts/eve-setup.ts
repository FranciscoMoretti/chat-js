import { assertPostgresLifecycleCompatibility } from "@/lib/eve/lifecycle/postgres/compatibility";
import { config } from "dotenv";
import { statSync, readFileSync } from "node:fs";
import { z } from "zod";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { installEvePostgresQueueFence } from "@/lib/eve/lifecycle/postgres/eve-queue-fence";
import { installEvePostgresResourceFence } from "@/lib/eve/lifecycle/postgres/eve-resource-fence";
import postgres from "postgres";
import { resolveEveSetup } from "./eve-setup-config";
import { resolveWorkflowDatabaseUrl } from "@/lib/eve/environment";
import { resolveWorkflowWorld } from "@/lib/eve/world-config";

const SETUP_MODE_ARGUMENT_INDEX = 2;
const MAXIMUM_SETUP_ARGUMENT_COUNT = 3;
const READINESS_CONNECTION_TIMEOUT_MILLISECONDS = 30_000;
const NO_MISSING_TABLES = 0;
const BOARD_WORKFLOW_POSTGRES_VERSION = "5.9.0";
const BOARD_WORKFLOW_MIGRATION_BOUNDARY = "1790985600000";

config({ path: [".env.worktree.local", ".env.local"], quiet: true });

/**
 * Validate the optional setup mode before resolving configuration.
 * @returns {string | undefined} Supplied mode; absent or empty values retain the default setup path.
 */
const readSetupMode = (): string | undefined => {
  const [mode] = process.argv.slice(SETUP_MODE_ARGUMENT_INDEX);
  if (
    process.argv.length > MAXIMUM_SETUP_ARGUMENT_COUNT ||
    (mode && !["--check", "--validate"].includes(mode))
  ) {
    throw new Error("Usage: eve-setup.ts [--check | --validate]");
  }
  return mode;
};

/**
 * Run provider migrations in a child because the provider CLI exits its process.
 * @param {string} databaseUrl - Validated PostgreSQL URL for the provider setup.
 * @returns {void} Completes after the provider command, or propagates its failure.
 */
const prepareProviderDatabase = (databaseUrl: string): void => {
  console.log("Preparing the configured EVE PostgreSQL world...");
  // The provider CLI exits the process, so isolate it from our lifecycle setup.
  execFileSync(
    process.execPath,
    [
      "-e",
      'import("@workflow/world-postgres/cli").then(({ setupDatabase }) => setupDatabase())',
    ],
    {
      env: { ...process.env, WORKFLOW_POSTGRES_URL: databaseUrl },
      stdio: "pipe",
      timeout: 120_000,
    }
  );
};

/**
 * Resolve the world and execute only the requested synchronous preparation stage.
 * @returns {{ mode: string | undefined; setup: ReturnType<typeof resolveEveSetup> }} Validated mode and world details for the readiness phase.
 */
const prepareEveSetupContext = (): {
  mode: string | undefined;
  setup: ReturnType<typeof resolveEveSetup>;
} => {
  const mode = readSetupMode();
  if (
    statSync(path.join("agent", "agent.ts"), {
      throwIfNoEntry: false,
    })?.isFile() !== true
  ) {
    throw new Error(
      `ChatJS setup could not find the starter agent at agent/agent.ts.`
    );
  }
  const setup = resolveEveSetup(
    resolveWorkflowWorld(),
    resolveWorkflowDatabaseUrl(process.env)
  );
  if (setup.managed) {
    console.log(
      "Workflow backend: Vercel (managed). No PostgreSQL workflow setup required."
    );
    return { mode, setup };
  }
  console.log("Workflow backend: PostgreSQL (local/self-hosted).");
  if (typeof mode !== "string" || mode === "") {
    prepareProviderDatabase(setup.databaseUrl);
  }
  return { mode, setup };
};

/**
 * Open the readiness connection and begin its deadline before the first await.
 * @param {string} databaseUrl - Validated PostgreSQL world URL.
 * @returns {{ connection: postgres.Sql; deadline: ReturnType<typeof setTimeout> }} Client and timer owned by the caller's finally block.
 */
const openReadinessConnection = (
  databaseUrl: string
): {
  connection: postgres.Sql;
  deadline: ReturnType<typeof setTimeout>;
} => {
  const connection = postgres(databaseUrl, { connect_timeout: 10, max: 1 });
  const deadline = setTimeout(() => {
    void connection.end({ timeout: 0 });
  }, READINESS_CONNECTION_TIMEOUT_MILLISECONDS);
  return { connection, deadline };
};

/**
 * Build the provider and optional local lifecycle table manifest in query order.
 * @returns {string[]} A fresh ordered table manifest for the readiness query.
 */
const requiredEveTables = (): string[] => {
  const required = [
    "workflow.workflow_runs",
    "workflow.workflow_events",
    "workflow.workflow_event_slots",
    "workflow.workflow_steps",
    "workflow.workflow_hooks",
    "workflow.workflow_waits",
    "workflow.workflow_stream_chunks",
    "workflow.workflow_invocations",
    "workflow.workflow_snapshots",
    "workflow.workflow_start_hook_admissions",
    "graphile_worker._private_jobs",
    "workflow.eve_resource_fences",
    "workflow.eve_session_retirements",
    "workflow.eve_queue_tasks",
  ];
  return required;
};

/**
 * Reject incomplete schemas and report the supported readiness coverage.
 * @param {readonly unknown[]} missing - Rows identifying requested tables missing from PostgreSQL.
 * @returns {void} Reports readiness, or throws the command's actionable schema error.
 */
const reportSchemaReadiness = (missing: readonly unknown[]): void => {
  if (missing.length > NO_MISSING_TABLES) {
    throw new Error(
      "EVE schema is incomplete. Run eve:setup with a database role allowed to apply migrations."
    );
  }
  console.log("EVE PostgreSQL connection and required tables are ready.");
  console.log("EVE lifecycle schema and write fences are ready.");
};

const run = async (): Promise<void> => {
  const { mode, setup } = prepareEveSetupContext();
  if (!setup.managed && mode !== "--validate") {
    const { connection, deadline } = openReadinessConnection(setup.databaseUrl);
    try {
      if (typeof mode !== "string" || mode === "") {
        await installEvePostgresResourceFence(connection);
        await installEvePostgresQueueFence(connection, "workflow_flows");
      }
      // Board uses the newer native runtime; Chat's cleanup compatibility remains pinned.
      const manifest = z
        .object({
          chatjs: z.object({ app: z.string() }).optional(),
          dependencies: z.record(z.string(), z.string()),
        })
        .parse(JSON.parse(readFileSync("package.json", "utf-8")));
      const boardBoundary =
        manifest.chatjs?.app === "board" &&
        manifest.dependencies["@workflow/world-postgres"] ===
          BOARD_WORKFLOW_POSTGRES_VERSION
          ? BOARD_WORKFLOW_MIGRATION_BOUNDARY
          : undefined;
      await assertPostgresLifecycleCompatibility(connection, boardBoundary);
      reportSchemaReadiness(
        await connection`
          select name from unnest(${requiredEveTables()}::text[]) as name
          where to_regclass(name) is null
        `
      );
    } finally {
      clearTimeout(deadline);
      await connection.end({ timeout: 1 });
    }
  }
};

void (async (): Promise<void> => {
  try {
    await run();
  } catch (error) {
    // Database/child-process errors can contain connection details. Never print them.
    if (
      error instanceof Error &&
      (error.message.startsWith("ChatJS setup") ||
        error.message.startsWith("Set WORKFLOW") ||
        error.message.startsWith("WORKFLOW_POSTGRES_URL must") ||
        error.message.startsWith("Usage:") ||
        error.message.startsWith("EVE schema"))
    ) {
      console.error(error.message);
    } else {
      console.error(
        "EVE setup/check failed. Check WORKFLOW_POSTGRES_URL, database permissions, TLS, and connectivity."
      );
    }
    process.exitCode = 1;
  }
})();
