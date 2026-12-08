import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
import { databaseConnection, databaseEnvOptions } from "./connection";

const workerDatabaseEnv = z.object({
  ...databaseEnvOptions,
  DATABASE_URL: z.string().min(1),
});
const connect = (environment: Parameters<typeof databaseConnection>[0]) => {
  const { url, options } = databaseConnection(environment);
  return drizzle(postgres(url, options));
};

let database: ReturnType<typeof connect> | undefined;

/** The host and its watcher reuse one Postgres pool. Worker discovery can import this module before credentials are configured. */
export const runtimeDatabase = (
  environment?: Parameters<typeof databaseConnection>[0]
) =>
  (database ??= connect(environment ?? workerDatabaseEnv.parse(process.env)));
