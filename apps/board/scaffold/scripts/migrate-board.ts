import path from "node:path";
import { config } from "dotenv";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { databaseConnection } from "../lib/db/connection";

config({ path: ".env.local", quiet: true });

const migrateBoard = async () => {
  if (
    process.argv.includes("--deployment") &&
    process.env.VERCEL_ENV !== "production"
  ) {
    return;
  }
  const settings = databaseConnection({
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_MIGRATION_URL: process.env.DATABASE_MIGRATION_URL,
  }, "migration");
  const migrationsFolder = path.resolve("lib/db/migrations");
  const migrations = readMigrationFiles({ migrationsFolder });
  if (migrations.length === 0) {
    throw new Error("Expected a Board database migration.");
  }
  const connection = postgres(settings.url, settings.options);
  try {
    const [history] = await connection<{ journal: string | null; accounts: string | null; users: string | null }[]>`
      select to_regclass('drizzle.__drizzle_migrations') as journal,
             to_regclass('public."FactoryBoardAccount"') as accounts,
             to_regclass('public."user"') as users
    `;
    const applied = typeof history?.journal === "string"
      ? await connection<{ createdAt: string; hash: string }[]>`
          select created_at::text as "createdAt", hash
          from drizzle.__drizzle_migrations
          order by created_at
        `
      : [];
    const hasAccountTables =
      typeof history?.accounts === "string" || typeof history?.users === "string";
    if (
      (hasAccountTables && applied.length === 0) ||
      applied.some((entry, index) =>
        entry.hash !== migrations[index]?.hash ||
        Number(entry.createdAt) !== migrations[index]?.folderMillis
      )
    ) {
      throw new Error("The database migration history does not match this Board app. Select the database created for this recipe.");
    }
    await migrate(drizzle(connection), { migrationsFolder });
  } finally {
    await connection.end();
  }
};

await migrateBoard();
