import { getEveEnv } from "./connection-env";
import { connectAgent } from "./worker-host";
import { resolveWorkflowWorld } from "./world-config";

/** Check the agent configuration before starting a batch. No network I/O or credentials are returned. */
export const assertAgentConfigured = (): void => {
  const env = getEveEnv();
  if (!(
    typeof env.EVE_INTERNAL_ORIGIN === "string" &&
    env.EVE_INTERNAL_ORIGIN !== "" &&
    typeof env.EVE_GATEWAY_SECRET === "string" &&
    env.EVE_GATEWAY_SECRET !== "" &&
    (connectAgent ||
      resolveWorkflowWorld(env) === "vercel" ||
      (typeof env.WORKFLOW_POSTGRES_URL === "string" &&
        env.WORKFLOW_POSTGRES_URL !== ""))
  )) {
    throw new Error(
      "Configure the Eve origin, gateway secret and local workflow database (outside Vercel) before starting a conversation."
    );
  }
};
