import { installedDatabaseSchemas } from "@/chatjs/generated/installed-database";

export const databaseSchemas = [
  "./lib/db/account-schema.ts",
  ...installedDatabaseSchemas,
  "./integrations/factory/lib/account-schema.ts",
];
