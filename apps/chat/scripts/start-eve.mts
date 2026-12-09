import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { workerRoot } from "../lib/eve/worker-root.ts";
import { workerCli } from "./worker-cli.mts";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const child = spawn(
  process.execPath,
  [workerCli, "start", "--host", "127.0.0.1", ...process.argv.slice(2)],
  {
    cwd: workerRoot,
    stdio: "inherit",
  }
);
process.once("SIGINT", () => {
  child.kill("SIGINT");
});
process.once("SIGTERM", () => {
  child.kill("SIGTERM");
});
child.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGTERM" ? 143 : 130);
});
