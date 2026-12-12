import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseConnection } from "./connection";
import { databaseEnvSchema } from "../hosting-env";

const connect = (environment: Parameters<typeof databaseConnection>[0]) => {
  const { url, options } = databaseConnection(environment);
  return drizzle(postgres(url, options));
};

let database: ReturnType<typeof connect> | undefined;

/** The host and its watcher reuse one Postgres pool. Worker discovery can import this module before credentials are configured. */
export const runtimeDatabase = () =>
  (database ??= connect(databaseEnvSchema.parse(process.env)));
