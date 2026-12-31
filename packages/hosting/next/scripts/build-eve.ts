import { connectAgent } from "@/lib/eve/worker-host";
import { resolveWorkflowWorld } from "@/lib/eve/world-config";
import { config } from "dotenv";
import { spawnSync } from "node:child_process";
import { workerCli } from "./worker-cli.mts";

const PROCESS_SUCCESS_STATUS = 0;

config({ path: ".env.local", quiet: true });

const buildingWebHost = process.argv.includes("--next-host");
if (connectAgent && buildingWebHost) {
  console.log("Connected agent manages its own workflow backend.");
  process.exit(PROCESS_SUCCESS_STATUS);
}

console.log(
  `Workflow backend: ${resolveWorkflowWorld() === "vercel" ? "Vercel (managed)" : "PostgreSQL (local/self-hosted)"}`
);

const backendCheck = spawnSync(
  process.execPath,
  ["--import", "tsx", "scripts/check-workflow-backend.ts"],
  {
    stdio: "inherit",
  }
);
if (backendCheck.status !== PROCESS_SUCCESS_STATUS) {
  throw new Error(
    "Workflow backend compatibility check failed. Run application migrations and verify the database backend before deploying."
  );
}

// withEve registers a separate Vercel service that builds and prewarms the
// worker. Local next start and explicit eve:build still need the worker here.
const skipWorkerBuild = process.env.VERCEL === "1" && buildingWebHost;

if (!skipWorkerBuild) {
  const result = spawnSync(process.execPath, [workerCli, "build"], {
    stdio: "inherit",
  });
  if (result.status !== PROCESS_SUCCESS_STATUS) {
    throw new Error("EVE build failed", { cause: result.error });
  }
}
