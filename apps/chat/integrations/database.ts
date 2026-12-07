import { installedDatabaseSchemas } from "@/chatjs/generated/installed-database";

export const databaseSchemas = [
  "./lib/db/schema.ts",
  ...installedDatabaseSchemas,
];
