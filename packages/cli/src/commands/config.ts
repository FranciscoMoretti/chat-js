import { projectDirectory } from "#cli/helpers/project-options";
import { Command } from "commander";
import type { PackageManager } from "#cli/types";
import { handleError } from "#cli/utils/handle-error";
import { inferPackageManager } from "#cli/utils/get-package-manager";
import { once } from "node:events";
import path from "node:path";
import { installedWebApp } from "../utils/installed-app";
import { spawn } from "node:child_process";

const EXIT_SUCCESS = 0;

const EVAL_SCRIPT = `
import { config } from "./lib/config";
import { agentConfig } from "./lib/agent-config";
import { agentOptions } from "./agent.config.ts";
import { application } from "./app.config.ts";
console.log(JSON.stringify({ ...config, ai: agentConfig, application, agentOptions }, null, 2));
`;

const AGENT_EVAL_SCRIPT = `
import { agentOptions } from "./agent.config.ts";
console.log(JSON.stringify({ agentOptions }, null, 2));
`;

const getTsEvalCommand = (
  pm: PackageManager,
  script: string
): [string, string[]] => {
  switch (pm) {
    case "bun": {
      return ["bun", ["--eval", script]];
    }
    case "pnpm": {
      return ["pnpm", ["dlx", "tsx", "--eval", script]];
    }
    case "yarn": {
      return ["yarn", ["dlx", "tsx", "--eval", script]];
    }
    case "npm": {
      return ["npx", ["tsx", "--eval", script]];
    }
    // No default
  }
  return ["npx", ["tsx", "--eval", script]];
};

export const config = new Command()
  .name("config")
  .description(
    "print the resolved configuration for the current ChatJS project"
  )
  .addOption(projectDirectory())
  .action(async (opts: { readonly cwd: string }) => {
    try {
      const cwd = path.resolve(opts.cwd);

      const pm = inferPackageManager(cwd);
      const [cmd, args] = getTsEvalCommand(
        pm,
        (await installedWebApp(cwd)) === undefined
          ? AGENT_EVAL_SCRIPT
          : EVAL_SCRIPT
      );

      const child = spawn(cmd, args, {
        cwd,
        stdio: ["ignore", "inherit", "pipe"],
      });

      const stderr: string[] = [];
      child.stderr.on("data", (data): void => {
        stderr.push(String(data));
      });

      let closeEvent: readonly unknown[];
      try {
        closeEvent = await once(child, "close");
      } catch (error) {
        throw new Error(
          `Could not spawn ${cmd}. Make sure ${pm} is installed. ${error instanceof Error ? error.message : String(error)}`,
          {
            cause: error,
          }
        );
      }

      const [code] = closeEvent;
      if (code !== EXIT_SUCCESS) {
        throw new Error(`Failed to resolve config:\n${stderr.join("").trim()}`);
      }
    } catch (error) {
      handleError(error);
    }
  });
