import { eveEnvSchema } from "./env-schema";
import { resolveEveEnvironment } from "./environment";

import { connectAgent } from "./worker-host";

const readEveEnv = () => {
  if (!connectAgent) {
    return eveEnvSchema.parse({
      ...process.env,
      ...resolveEveEnvironment(process.env),
    });
  }
  // Connected apps never open the workflow store, even for deletion.
  return eveEnvSchema
    .extend({
      WORKFLOW_POSTGRES_URL:
        eveEnvSchema.shape.WORKFLOW_POSTGRES_URL.optional(),
    })
    .parse({ ...process.env, WORKFLOW_POSTGRES_URL: undefined });
};

// Importing the SDK for discovery must not require a running worker.
let environment: ReturnType<typeof readEveEnv> | undefined;
export const getEveEnv = () => (environment ??= readEveEnv());
