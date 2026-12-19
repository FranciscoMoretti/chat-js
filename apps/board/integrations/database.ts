import { installedDatabaseSchemas } from "@/chatjs/generated/installed-database";

export const databaseSchemas = [
  ...installedDatabaseSchemas,
  "./lib/account-schema.ts",
];
