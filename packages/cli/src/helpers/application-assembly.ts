import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  ApplicationId,
  WebApplicationId,
} from "../../../registry/applications";
import { applications } from "../../../registry/applications";
import {
  portableModules,
  resolveAgentCapabilities,
} from "../../../registry/agent-capabilities";
import type { InstallationSelection } from "../../../registry/installation";
import type { PackageManager } from "#cli/types";
import { generateBaseline } from "#cli/utils/generate-baseline";
import { runCommand } from "#cli/utils/run-command";
import { writeAgentConfiguration } from "./agent-configuration";
import type { AgentRecipe } from "./agent-recipe";
import { boardAssembly } from "./board-application";
import { installEveIntegrations } from "./eve-integrations";
import {
  installProjectChannels,
  scaffoldAgentProject,
} from "./project-channels";
import { parseJsonObject, requireJsonObject } from "./json-object";

interface Stage {
  cwd: string;
  selection: InstallationSelection;
  recipe?: AgentRecipe;
}
type WebConfiguration = Stage & {
  app: string;
  agent: string;
  gateway: string;
  defaultModel: string;
};
export interface WebAssembly {
  product: WebApplicationId;
  configure: (input: WebConfiguration) => Promise<void>;
  migrations?: (recipe: AgentRecipe) => AgentRecipe["board"];
}
export interface Assembly {
  web?: WebAssembly;
  scaffold?: (stage: Stage, name: string) => Promise<void>;
  prepareWorker?: (input: Stage, selected: readonly string[]) => Promise<void>;
}

/** Adapters own product files. The staging pipeline owns ordering and recipe capture. */
const assemblies: Record<ApplicationId, Assembly> = {
  chat: {
    web: {
      product: "chat",
      async configure({ cwd, selection, app, agent }) {
        await writeFile(
          path.join(cwd, "app.config.ts"),
          `${app}\nexport const application = { dependencies: ${JSON.stringify(applications.chat.dependencies)} as const };\n`
        );
        await writeAgentConfiguration(cwd, selection.agent, agent);
      },
    },
  },
  board: boardAssembly,
  none: {
    async scaffold({ cwd, selection, recipe }: Stage, name: string) {
      await scaffoldAgentProject(cwd, name);
      if (recipe) {
        await Promise.all(
          recipe.native.map(async (file) => {
            await writeFile(path.join(cwd, file.path), file.content);
          })
        );
      }
      await writeAgentConfiguration(cwd, selection.agent);
    },
  },
};

export const planApplication = (
  selection: InstallationSelection,
  packageManager: PackageManager
) => {
  const id = selection.app?.kind ?? "chat";
  const descriptor = applications[id];
  if (descriptor.requiresBun && packageManager !== "bun") {
    throw new Error(
      `Create a ${descriptor.label} with Bun so its worker lockfile is honored.`
    );
  }
  const capabilities = resolveAgentCapabilities(id, selection);
  if (capabilities.excluded.length) {
    throw new Error(
      capabilities.excluded
        .map(({ id: item, issue }) => `${item}: ${issue}`)
        .join("\n")
    );
  }
  return {
    id,
    descriptor,
    capabilities,
    assembly: assemblies[id],
    selection,
    packageManager,
  };
};

export const installMigrations = async (
  cwd: string,
  packageManager: PackageManager,
  web: WebAssembly,
  recipe?: AgentRecipe
) => {
  const files = recipe && web.migrations?.(recipe);
  if (!files) {
    await generateBaseline(cwd, packageManager);
    return;
  }
  await Promise.all(
    files.map(async (file) => {
      const target = path.join(cwd, file.path);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, file.content);
    })
  );
};

const workerRuntime = async (worker: string) => {
  const pkg = parseJsonObject(
    await readFile(path.join(worker, "package.json"), "utf-8"),
    "Worker manifest"
  );
  const { eve } = requireJsonObject(pkg.dependencies, "Worker dependencies");
  if (typeof eve !== "string") {
    throw new TypeError("Missing EVE runtime dependency.");
  }
  return eve;
};

type Plan = ReturnType<typeof planApplication>;

export const prepareWorker = async (
  cwd: string,
  plan: Plan,
  recipe?: AgentRecipe
) => {
  const { id, assembly, capabilities, selection, packageManager } = plan;
  // Only explicit selections need files. EVE supplies implicit defaults itself.
  const modules = portableModules.filter(
    (item) => selection.eve?.includes(item.id) === true
  );
  await Promise.all(
    modules.map(async (item) => {
      const file = path.join(
        cwd,
        plan.descriptor.workerRoot,
        "agent",
        item.path
      );
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, item.source, { flag: "wx" });
    })
  );
  await assembly.prepareWorker?.(
    { cwd, selection, recipe },
    capabilities.selected
  );
  await installProjectChannels(
    cwd,
    selection.channels ?? [],
    packageManager,
    id
  );
};

export const installWorker = async (
  cwd: string,
  plan: Plan,
  recipe?: AgentRecipe
) => {
  const { descriptor, capabilities, selection, packageManager } = plan;
  const worker = path.join(cwd, descriptor.workerRoot);
  const separate = descriptor.workerRoot !== ".";
  if (separate || !descriptor.web) {
    const frozen = recipe !== undefined;
    await runCommand(
      packageManager,
      frozen ? ["install", "--frozen-lockfile"] : ["install"],
      worker
    );
  }
  const runtime = await workerRuntime(worker);
  const sources = await installEveIntegrations(
    worker,
    capabilities.native,
    packageManager,
    recipe?.eve,
    selection.eveRegistries
  );
  // Catalog items may add a different tested EVE version. Keep the starter's runtime.
  if (
    !recipe &&
    capabilities.native.length &&
    (await workerRuntime(worker)) !== runtime
  ) {
    await runCommand(
      packageManager,
      [
        packageManager === "npm" ? "install" : "add",
        packageManager === "npm" ? "--save-exact" : "--exact",
        `eve@${runtime}`,
      ],
      worker
    );
  }
  return sources;
};
