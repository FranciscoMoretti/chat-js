import { resolveWorkflowWorld } from "@/lib/eve/world-config";
import { config } from "dotenv";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROCESS_SUCCESS_STATUS = 0;

config({ path: [".env.worktree.local", ".env.local", ".env"], quiet: true });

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
const vercelBuildsWorker =
  process.env.VERCEL === "1" && process.argv.includes("--next-host");

if (!vercelBuildsWorker) {
  const eveCli = fileURLToPath(
    new URL("bin/eve.js", import.meta.resolve("eve/package.json"))
  );
  const result = spawnSync(process.execPath, [eveCli, "build"], {
    stdio: "inherit",
  });
  if (result.status !== PROCESS_SUCCESS_STATUS) {
    throw new Error("EVE build failed", { cause: result.error });
  }
}
