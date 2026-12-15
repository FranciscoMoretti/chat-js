import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseConnection } from "./connection";
import { databaseEnvSchema } from "./env-schema";

// Independent waiters must not exhaust the pool needed by the work they guard.
export const createPostgresPool = (
  limits?: Readonly<{
    max: number;
    idle_timeout: number;
    prepare: boolean;
  }>
) => {
  const { url, options } = databaseConnection(
    databaseEnvSchema.parse(process.env)
  );
  return postgres(
    url,
    limits
      ? {
          ...options,
          ...limits,
          max: Math.min(options.max ?? limits.max, limits.max),
        }
      : options
  );
};

const connect = () => drizzle(createPostgresPool());

let database: ReturnType<typeof connect> | undefined;

/** The host and its watcher reuse one Postgres pool. Worker discovery can import this module before credentials are configured. */
export const runtimeDatabase = () => (database ??= connect());
