import { installedDatabaseSchemas } from "@/chatjs/generated/installed-database";

export const databaseSchemas = [
  ...installedDatabaseSchemas,
  "./integrations/worker/lib/account-schema.ts",
];
