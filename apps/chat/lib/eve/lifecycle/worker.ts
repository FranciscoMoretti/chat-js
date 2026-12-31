import type { SupportedLifecycleProvider } from "./provider";
import { createEveLifecycleProvider } from "./provider";
import { getEveEnv } from "../connection-env";
import { resolveWorkflowWorld } from "../world-config";

// Selection alone performs no database work. Family retirement checks compatibility
// before revoking access; each provider operation also checks its own entrypoint.
// This does not establish sandbox coverage; the local coordinator still owns it.
export const workerDeletionLifecycle = (): SupportedLifecycleProvider => {
  const env = getEveEnv();
  const lifecycle = createEveLifecycleProvider({
    databaseUrl: env.WORKFLOW_POSTGRES_URL,
    world: resolveWorkflowWorld(env),
  });
  if (!lifecycle.supported) {
    throw new Error(lifecycle.reason);
  }
  return lifecycle;
};
