import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  ApplicationId,
  WebApplicationId,
} from "../../../registry/applications";
import { resolveProject } from "../../../registry/project-plan";
import { presetFiles } from "../../../registry/agent-capabilities";
import type { InstallationSelection } from "../../../registry/installation";
import type { PackageManager } from "#cli/types";
import { optionalDirectoryFiles } from "#cli/utils/installation-files";
import { generateBaseline } from "#cli/utils/generate-baseline";
import { runCommand } from "#cli/utils/run-command";
import type { AgentRecipe, RecipeFile } from "./agent-recipe";
import { installers } from "./installers.generated";
import { installEveIntegrations } from "./eve-integrations";
import { installProjectChannels } from "./project-channels";
import { parseJsonObject, requireJsonObject } from "./json-object";

interface Stage {
  cwd: string;
  selection: InstallationSelection;
  recipe?: AgentRecipe;
}
export type WebConfiguration = Stage & {
  app: string;
};
export interface WebAssembly<Id extends string = WebApplicationId> {
  product: Id;
  configure: (input: WebConfiguration) => Promise<void>;
  migrations?: (artifacts: readonly RecipeFile[]) => readonly RecipeFile[];
}
export type Assembly<Id extends ApplicationId> = (Id extends WebApplicationId
  ? { web: WebAssembly<Id>; scaffold?: never }
  : {
      web?: never;
      scaffold: (stage: Stage, name: string) => Promise<void>;
    }) & {
  artifacts?: {
    paths: (cwd: string) => Promise<string[]>;
    validate: (paths: ReadonlySet<string>) => void;
  };
  prepareWorker?: (input: Stage, selected: readonly string[]) => Promise<void>;
};

export const assemblies: { [Id in ApplicationId]: Assembly<Id> } = installers;

export const planApplication = (
  selection: InstallationSelection,
  packageManager: PackageManager
) => {
  const project = resolveProject(selection);
  const { id, issues } = project;
  if (issues.length) {
    throw new Error(issues.join("\n"));
  }
  return {
    ...project,
    assembly: assemblies[id],
    packageManager,
  };
};

export const installMigrations = async (
  cwd: string,
  packageManager: PackageManager,
  web: WebAssembly,
  recipe?: AgentRecipe
) => {
  const files = recipe && web.migrations?.(recipe.artifacts ?? []);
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

const workerRuntime = async (cwd: string) => {
  const pkg = parseJsonObject(
    await readFile(path.join(cwd, "package.json"), "utf-8"),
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
  await assembly.prepareWorker?.(
    { cwd, selection, recipe },
    capabilities.selected
  );
  // Capture app bindings before installing the user's native modules.
  const host = new Set(
    plan.infrastructure.web && !plan.infrastructure.channelOnly
      ? await optionalDirectoryFiles(cwd, "agent")
      : []
  );
  host.delete("agent/options.ts");
  for (const tool of selection.agent?.disabledDefaultTools ?? []) {
    host.delete(`agent/tools/${tool.slice("tool/".length)}.ts`);
  }
  // Only explicit selections need files. EVE supplies implicit defaults itself.
  const modules = presetFiles.filter(
    (item) => plan.distribution.eve?.includes(item.id) === true
  );
  await Promise.all(
    modules.map(async (item) => {
      const file = path.join(cwd, "agent", item.path);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, item.source, { flag: "wx" });
    })
  );
  await installProjectChannels(
    cwd,
    selection.channels ?? [],
    packageManager,
    id,
    plan.infrastructure.workflows === "external"
  );
  return host;
};

export const installWorker = async (
  cwd: string,
  plan: Plan,
  recipe?: AgentRecipe
) => {
  const { descriptor, capabilities, selection, packageManager } = plan;
  if (!descriptor.web) {
    const frozen = recipe !== undefined;
    await runCommand(
      packageManager,
      frozen ? ["install", "--frozen-lockfile"] : ["install"],
      cwd
    );
  }
  const runtime = await workerRuntime(cwd);
  const sources = await installEveIntegrations(
    cwd,
    capabilities.native,
    packageManager,
    recipe?.eve,
    selection.eveRegistries
  );
  // Catalog items may add a different tested EVE version. Keep the starter's runtime.
  if (
    !recipe &&
    capabilities.native.length &&
    (await workerRuntime(cwd)) !== runtime
  ) {
    await runCommand(
      packageManager,
      [
        packageManager === "npm" ? "install" : "add",
        packageManager === "npm" ? "--save-exact" : "--exact",
        `eve@${runtime}`,
      ],
      cwd
    );
  }
  return sources;
};
