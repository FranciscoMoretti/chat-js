import { projectDirectory } from "#cli/helpers/project-options";
import { Command } from "commander";
import type { PackageManager } from "#cli/types";
import { handleError } from "#cli/utils/handle-error";
import { inferPackageManager } from "#cli/utils/get-package-manager";
import { once } from "node:events";
import path from "node:path";
import { installedProject } from "../utils/installed-app";
import { readPluginDescriptors } from "../utils/installed-plugins";
import { readToolSources } from "../utils/sync-tools";
import { readProviderId } from "../utils/provider-config";
import { optionalFile } from "../utils/installation-files";
import { recipePath } from "../helpers/agent-recipe";
import {
  hostingSchema,
  resolveInfrastructure,
} from "../../../registry/infrastructure";
import { z } from "zod";
import { spawn } from "node:child_process";

const EXIT_SUCCESS = 0;

// Recipes describe installation choices. Never report a historical plugin
// selection or provider as installed, or echo arbitrary options and credentials.
const recipeHosting = z.object({
  selection: z.object({ hosting: hostingSchema.optional() }),
});

const inspection = async (cwd: string) => {
  const { app, hosting } = await installedProject(cwd);
  const recipe = await optionalFile(path.join(cwd, recipePath));
  const selected = recipe
    ? recipeHosting.parse(JSON.parse(recipe.toString("utf-8"))).selection
    : undefined;
  const plan = resolveInfrastructure({
    app,
    hosting: hosting ? { ...selected?.hosting, ...hosting } : selected?.hosting,
  });
  const infrastructure = {
    target: plan.target,
    database: plan.database,
    workflows: plan.workflows,
  };
  if (app.kind === "none") {
    return `import agentOptions from "./agent/agent.ts";
console.log(JSON.stringify({agentOptions, installation: ${JSON.stringify({ app, infrastructure })}},null,2));`;
  }
  const [plugins, tools, storage, sandbox] = await Promise.all([
    readPluginDescriptors(cwd),
    readToolSources(cwd),
    plan.includedStorage ?? readProviderId(cwd, "storage"),
    readProviderId(cwd, "sandbox"),
  ]);
  const installation = {
    app,
    infrastructure: { ...infrastructure, storage, sandbox },
    plugins: plugins.map((plugin) => plugin.id).toSorted(),
    tools: tools.definitions.map((tool) => tool.id).toSorted(),
  };
  return `import { config } from "./lib/config";
import { modelPolicy } from "./lib/model-policy";
import { gatewayType } from "./chatjs/providers/gateway-defaults";
${plan.channelOnly ? "" : 'import { agentOptions } from "./agent/options.ts";'}
console.log(JSON.stringify({ ...config, ai: { gateway: gatewayType, ...modelPolicy }, ${plan.channelOnly ? "" : "agentOptions,"} installation: ${JSON.stringify(installation)} }, null, 2));`;
};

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
      const [cmd, args] = getTsEvalCommand(pm, await inspection(cwd));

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
