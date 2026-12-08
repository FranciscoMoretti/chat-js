import { checkDatabase } from "@/lib/db/health";

export const workerDependencies: Record<
  "database",
  (signal: AbortSignal) => Promise<void>
> = {
  database: checkDatabase,
};
