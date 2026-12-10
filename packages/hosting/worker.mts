import { createRequire } from "node:module";
import path from "node:path";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

export const resolveWorkerCli = (workerRoot: string): string => {
  const fromWorker = createRequire(path.resolve(workerRoot, "package.json"));
  return path.join(
    path.dirname(fromWorker.resolve("eve/package.json")),
    "bin/eve.js"
  );
};

/** Run the web starter's private worker with the project environment. */
export const startWorker = (
  workerRoot: string,
  args: readonly string[]
): void => {
  if (existsSync(".env.local")) {
    process.loadEnvFile(".env.local");
  }

  const child = spawn(
    process.execPath,
    [resolveWorkerCli(workerRoot), "start", "--host", "127.0.0.1", ...args],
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
};
