import { requiresGuestBalanceMigrationRollout } from "./guest-balance-rollout";
import path from "node:path";

import { config } from "dotenv";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { databaseConnection } from "./connection";
import {
  KNOWN_CHATJS_TABLE_NAMES,
  getMigrationHistoryProblem,
} from "./migration-history";

config({
  path: ".env.local",
});

const NO_DISCOVERED_MIGRATIONS = 0;
const FIRST_ROW_INDEX = 0;

const runMigrate = async (): Promise<void> => {
  // Deployment builds preserve the Vercel preview safeguard. Explicit db:migrate
  // runs on every host and never relies on a deployment vendor's environment.
  if (
    process.argv.includes("--deployment") &&
    process.env.VERCEL_ENV !== "production"
  ) {
    console.log(
      "Skipping automatic migrations outside a production Vercel deployment"
    );
    return;
  }

  const settings = databaseConnection(
    {
      DATABASE_MIGRATION_URL: process.env.DATABASE_MIGRATION_URL,
      DATABASE_URL: process.env.DATABASE_URL,
    },
    "migration"
  );
  const connection = postgres(settings.url, settings.options);
  const db = drizzle(connection);
  const migrationsFolder = path.resolve(process.cwd(), "lib/db/migrations");

  console.log("⏳ Running migrations...");

  const start = Date.now();
  try {
    const migrations = readMigrationFiles({ migrationsFolder });
    if (migrations.length === NO_DISCOVERED_MIGRATIONS) {
      throw new Error("Expected at least one EVE database migration.");
    }

    const migrationTable = await connection.unsafe<
      { migrationTableExists: boolean }[]
    >(
      `select to_regclass('drizzle.__drizzle_migrations') is not null as "migrationTableExists"`
    );
    const migrationTableRow = migrationTable.at(FIRST_ROW_INDEX);
    const migrationTableExists = Boolean(
      migrationTableRow && migrationTableRow.migrationTableExists
    );
    const applied = migrationTableExists
      ? await connection.unsafe<{ createdAt: string; hash: string }[]>(
          `select "created_at"::text as "createdAt", "hash"
           from "drizzle"."__drizzle_migrations"
           order by "created_at"`
        )
      : [];
    const chatJsTableCheck = await connection<{ hasChatJsTables: boolean }[]>`
      select exists (
        select 1
        from pg_tables
        where schemaname = 'public'
          and tablename in ${connection([...KNOWN_CHATJS_TABLE_NAMES])}
      ) as "hasChatJsTables"
    `;
    const chatJsTableRow = chatJsTableCheck.at(FIRST_ROW_INDEX);
    const historyProblem = getMigrationHistoryProblem({
      applied: applied.map(
        (entry: Readonly<{ createdAt: string; hash: string }>) => ({
          createdAt: Number(entry.createdAt),
          hash: entry.hash,
        })
      ),
      available: migrations.map(
        (migration: {
          readonly folderMillis: number;
          readonly hash: string;
        }) => ({
          createdAt: migration.folderMillis,
          hash: migration.hash,
        })
      ),
      hasChatJsTables: Boolean(
        chatJsTableRow && chatJsTableRow.hasChatJsTables
      ),
    });
    if (typeof historyProblem === "string" && historyProblem !== "") {
      throw new Error(
        `${historyProblem}\n\nMigrations stopped before changing the database. Keep this database untouched if it contains EVE data. Create a backup, provision a fresh empty database for this EVE-only scaffold, and update DATABASE_URL and DATABASE_MIGRATION_URL to that database before retrying.`
      );
    }

    if (
      requiresGuestBalanceMigrationRollout({
        coordinated: process.argv.includes("--coordinated"),
        applied: applied.map((entry) => ({
          createdAt: Number(entry.createdAt),
          hash: entry.hash,
        })),
        available: migrations.map((entry) => ({
          createdAt: entry.folderMillis,
          hash: entry.hash,
        })),
      })
    ) {
      throw new Error(
        "Migration 0021 drops guest balance columns used by older app and worker versions. Migration stopped before changing the database. Back up the database, stop incoming traffic and drain older app and worker processes, run bun db:migrate --coordinated explicitly, then deploy the matching app and worker revision before restoring traffic. Do not restart older versions against the migrated schema."
      );
    }

    const [workspaceSchema] = await connection<{ available: boolean }[]>`
      select to_regclass('public."EveWorkspace"') is not null
        and to_regclass('public."EveDispatch"') is not null as available
    `;
    if (workspaceSchema?.available) {
      const [legacyClaims] = await connection<{ pending: boolean }[]>`
        select exists (
          select 1
          from "EveWorkspace" workspace
          join "EveDispatch" dispatch
            on dispatch."ownerId" = workspace."ownerId"
            and dispatch."operationId" = workspace."activeOperationId"
          where dispatch."deliveryId" is null
            and (
              dispatch.kind = 'copy'
              or (
                dispatch.kind = 'create'
                and dispatch."sessionId" is not null
                and jsonb_typeof(dispatch.intent -> 'fork') = 'object'
              )
            )
        ) as pending
      `;
      if (legacyClaims?.pending) {
        throw new Error(
          "Resolve active legacy EVE seed operations with the previous ChatJS app and worker before upgrading. Their workspace claims must be cleared by the previous runtime."
        );
      }
    }

    await migrate(db, { migrationsFolder });
    // Existing chat rows can be large: build outside Drizzle's transaction so
    // regular chat writes remain available during rollout.
    const titleIndexRows = await connection<{ valid: boolean }[]>`
      select indisvalid as valid from pg_index
      where indexrelid = to_regclass('public."EveChat_search_title"')
    `;
    const titleIndex = titleIndexRows.at(FIRST_ROW_INDEX);
    if (titleIndex && !titleIndex.valid) {
      // An interrupted concurrent build leaves an invalid index; retry it.
      await connection.unsafe('DROP INDEX CONCURRENTLY "EveChat_search_title"');
    }
    await connection.unsafe(
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "EveChat_search_title"
       ON "EveChat" USING gin (to_tsvector('simple', "title"))`
    );
    const usageIndexRows = await connection<{ valid: boolean }[]>`
      select indisvalid as valid from pg_index
      where indexrelid = to_regclass('public."EveUsage_unpriced_owner"')
    `;
    const usageIndex = usageIndexRows.at(FIRST_ROW_INDEX);
    if (usageIndex && !usageIndex.valid) {
      await connection.unsafe(
        'DROP INDEX CONCURRENTLY "EveUsage_unpriced_owner"'
      );
    }
    await connection.unsafe(
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "EveUsage_unpriced_owner"
       ON "EveUsage" USING btree ("ownerId") WHERE "costUsd" IS NULL`
    );
  } finally {
    await connection.end();
  }
  const end = Date.now();

  console.log("✅ Migrations completed in", end - start, "ms");
};

void (async (): Promise<void> => {
  try {
    await runMigrate();
  } catch (error) {
    console.error("❌ Migration failed");
    console.error(error);
    process.exitCode = 1;
  }
})();
