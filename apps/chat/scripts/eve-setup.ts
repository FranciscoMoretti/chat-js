import { config } from "dotenv";
import { connectAgent, workerOrigin } from "@/lib/eve/worker-host";
import { getEveEnv } from "@/lib/eve/connection-env";
import { checkWorker } from "@/lib/eve/health";
import { setupWorkflows } from "./setup-workflows";

const SETUP_MODE_ARGUMENT_INDEX = 2;
const MAXIMUM_SETUP_ARGUMENT_COUNT = 3;

config({ path: [".env.worktree.local", ".env.local"], quiet: true });

/**
 * Validate the optional setup mode before resolving configuration.
 * @returns {string | undefined} Supplied mode; absent or empty values retain the default setup path.
 */
const readSetupMode = (): string | undefined => {
  const [mode] = process.argv.slice(SETUP_MODE_ARGUMENT_INDEX);
  if (
    process.argv.length > MAXIMUM_SETUP_ARGUMENT_COUNT ||
    (mode && !["--check", "--validate"].includes(mode))
  ) {
    throw new Error("Usage: eve-setup.ts [--check | --validate]");
  }
  return mode;
};

void (async (): Promise<void> => {
  try {
    const mode = readSetupMode();
    if (connectAgent) {
      try {
        workerOrigin(getEveEnv().EVE_INTERNAL_ORIGIN);
      } catch {
        throw new Error(
          "ChatJS setup requires the separate worker’s EVE_INTERNAL_ORIGIN, EVE_GATEWAY_SECRET and workflow configuration."
        );
      }
    }

    if (connectAgent && mode === "--check") {
      try {
        await checkWorker(AbortSignal.timeout(10_000));
      } catch {
        throw new Error(
          "ChatJS setup could not reach a ready EVE worker. Check EVE_INTERNAL_ORIGIN and the worker deployment."
        );
      }
    }

    await setupWorkflows(mode);
  } catch (error) {
    // Database/child-process errors can contain connection details. Never print them.
    if (
      error instanceof Error &&
      (error.message.startsWith("ChatJS setup") ||
        error.message.startsWith("Set WORKFLOW") ||
        error.message.startsWith("WORKFLOW_POSTGRES_URL must") ||
        error.message.startsWith("Usage:") ||
        error.message.startsWith("EVE schema"))
    ) {
      console.error(error.message);
    } else {
      console.error(
        "EVE setup/check failed. Check WORKFLOW_POSTGRES_URL, database permissions, TLS, and connectivity."
      );
    }
    process.exitCode = 1;
  }
})();
