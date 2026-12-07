import { installedDatabaseSchemas } from "@/chatjs/generated/installed-database";

export const databaseSchemas = [
  ...installedDatabaseSchemas,
  "./integrations/factory/lib/account-schema.ts",
];
