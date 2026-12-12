import { eveEnvSchema } from "../hosting-env";
import { resolveEveEnvironment } from "./environment";

const readEveEnv = () =>
  eveEnvSchema.parse({
    ...process.env,
    ...resolveEveEnvironment(process.env),
  });

// Importing the SDK for discovery must not require a running worker.
let environment: ReturnType<typeof readEveEnv> | undefined;
export const getEveEnv = () => (environment ??= readEveEnv());
