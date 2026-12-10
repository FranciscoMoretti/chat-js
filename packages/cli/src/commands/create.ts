import {
  selectionCommand,
  parseCreateFlags,
} from "#cli/helpers/selection-options";
import type { CreateSelectionFlags } from "#cli/helpers/selection-options";
import { defaultAuthProviders } from "../../../registry/installation";
import { installEveIntegrations } from "#cli/helpers/eve-integrations";
import { registryResolution } from "#cli/registry/resolution-context";
import { parseAgentRecipe, writeAgentRecipe } from "#cli/helpers/agent-recipe";
import type { AgentRecipe } from "#cli/helpers/agent-recipe";
import {
  configureBoardApplication,
  configureBoardWorker,
} from "#cli/helpers/board-application";
import {
  readCreateInstallation,
  assertExclusiveInstallation,
} from "#cli/helpers/create-installation";
import { optionalDirectoryFiles } from "#cli/utils/installation-files";
import {
  installProjectChannels,
  scaffoldAgentProject,
} from "#cli/helpers/project-channels";
import {
  writeAgentConfiguration,
  writeNativeAgentConfiguration,
} from "#cli/helpers/agent-configuration";
import { recordInstalledSource } from "#cli/utils/source-receipt";
import { scaffoldNativeProject } from "#cli/helpers/native-scaffold";
import { createStagedProject } from "#cli/helpers/staged-project";
import { generateBaseline } from "#cli/utils/generate-baseline";
import {
  createSelectionFromFlags,
  promptCreateMenu,
} from "#cli/helpers/create-menu";
import { resolveStorage } from "#cli/registry/storage";
import type { InstallationSelection } from "../../../registry/installation";
import type { AuthProvider, CoreFeatureKey, PackageManager } from "#cli/types";
import { configureSandboxProvider } from "#cli/helpers/sandbox-provider";
import { resolveSandbox } from "#cli/registry/sandboxes";
import { installPlan, plannedSourceTargets } from "#cli/utils/install-plan";
import { intro, outro } from "@clack/prompts";
import { choose, promptAuth, promptProjectName } from "#cli/helpers/prompts";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { scaffoldElectron, scaffoldFromGit } from "#cli/helpers/scaffold";
import type { Command } from "commander";
import type { ReadonlyInput } from "#cli/helpers/readonly-input";
import { buildConfigTs } from "#cli/helpers/config-builder";
import {
  collectEnvChecklist,
  formatEnvChecklist,
} from "#cli/helpers/env-checklist";
import { configureGatewayProvider } from "#cli/helpers/gateway-provider";
import {
  configureStorageProvider,
  applyStorageOptions,
} from "#cli/helpers/storage-provider";
import { ensureTargetEmpty } from "#cli/helpers/ensure-target";
import {
  assertCreateShadcnReady,
  createShadcnArguments,
} from "#cli/helpers/create-shadcn-arguments";
import { handleError } from "#cli/utils/handle-error";
import { launcherPackageManager } from "#cli/utils/get-package-manager";
import { logger } from "#cli/utils/logger";
import { parseJsonObject } from "#cli/helpers/json-object";
import path from "node:path";
import { planInstallation } from "#cli/utils/installation-plan";
import { resolveGateway } from "#cli/registry/gateways";
import { runCommand } from "#cli/utils/run-command";
import { spinner } from "#cli/utils/spinner";
import { syncPlugins } from "#cli/utils/sync-plugins";
import { syncTools } from "#cli/utils/sync-tools";
import { z } from "zod";

const resolveCreateTarget = (
  targetArg: string | undefined
): {
  projectName: string;
  targetDir: string;
  displayPath: string;
} => {
  if (!(typeof targetArg === "string" && targetArg !== "")) {
    const projectName = "my-chat-app";
    return {
      displayPath: projectName,
      projectName,
      targetDir: path.resolve(process.cwd(), projectName),
    };
  }

  const targetDir = path.resolve(process.cwd(), targetArg);
  const projectName = path.basename(targetDir);
  const relativePath = path.relative(process.cwd(), targetDir);
  const outside =
    relativePath === ".." ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath);

  return {
    displayPath: outside ? targetDir : relativePath || ".",
    projectName,
    targetDir,
  };
};

const JSON_INDENT = 2;
const FIRST_CHARACTER = 0;
const NEXT_CHARACTER = 1;
const EMPTY_SELECTION_COUNT = 0;

const shellPath = (value: string): string => {
  const directory = value.startsWith("-") ? `./${value}` : value;
  return /^[a-zA-Z0-9_./-]+$/u.test(directory)
    ? directory
    : `'${directory.replaceAll("'", "'\"'\"'")}'`;
};

const createOptionsSchema = z.object({
  recipe: z.string().optional(),
  app: z.enum(["chat", "board", "none"]).optional(),
  appPreset: z.string().optional(),
  installation: z.string().optional(),
  fromGit: z.string().optional(),
  target: z.string().optional(),
  yes: z.boolean(),
});

type CreateOptions = z.infer<typeof createOptionsSchema> & CreateSelectionFlags;

interface CreateSetup {
  auth: Record<AuthProvider, boolean>;
  coreFeatures: Record<CoreFeatureKey, boolean>;
  gateway: Awaited<ReturnType<typeof resolveGateway>>["definition"]["id"];
  gatewaySelection: Awaited<ReturnType<typeof resolveGateway>>;
  plan: Awaited<ReturnType<typeof planInstallation>>;
  storage: ReturnType<typeof applyStorageOptions>;
  sandbox: Awaited<ReturnType<typeof resolveSandbox>> | undefined;
  withElectron: boolean;
}

interface ProjectTarget {
  appName: string;
  appPrefix: string;
  appUrl: string;
  displayPath: string;
  projectName: string;
  targetDir: string;
}

const promptProjectTarget = async (
  options: Readonly<CreateOptions>
): Promise<ProjectTarget> => {
  const initialTarget = resolveCreateTarget(options.target);
  const projectName = await promptProjectName(
    initialTarget.projectName,
    options.yes || options.target !== undefined
  );
  const targetDir =
    typeof options.target === "string" && options.target !== ""
      ? initialTarget.targetDir
      : path.resolve(process.cwd(), projectName);
  const displayPath =
    typeof options.target === "string" && options.target !== ""
      ? initialTarget.displayPath
      : projectName;
  const appName = projectName
    .split("-")
    .map(
      (word): string =>
        word.charAt(FIRST_CHARACTER).toUpperCase() + word.slice(NEXT_CHARACTER)
    )
    .join(" ");

  return {
    appName,
    appPrefix: projectName,
    appUrl: "http://localhost:3000",
    displayPath,
    projectName,
    targetDir,
  };
};

const prepareCreateSetup = async (
  selection: InstallationSelection,
  targetDir: string,
  useDefaultModelPicker = false
): Promise<CreateSetup> => {
  const storage = applyStorageOptions(
    await resolveStorage(selection.storage?.source ?? "memory", targetDir),
    selection.storage?.options ?? {}
  );
  const plan = await planInstallation(
    targetDir,
    {
      ...selection,
      auth: selection.auth ?? defaultAuthProviders,
      storage: { source: storage.source, options: storage.options },
    },
    {
      fresh: true,
      requireToolKind: true,
      useDefaultModelPicker:
        useDefaultModelPicker && selection.app?.kind !== "board",
    }
  );
  const gatewaySelection = await resolveGateway(
    selection.gateway ?? "vercel",
    targetDir
  );
  const plugins = new Set(plan.plugins.map((plugin) => plugin.id));
  if (selection.app?.kind === "board" && plugins.has("desktop")) {
    throw new Error("The desktop companion requires a Chat app.");
  }
  const providers: readonly AuthProvider[] =
    selection.auth ?? defaultAuthProviders;
  return {
    auth: {
      github: providers.includes("github"),
      google: providers.includes("google"),
      vercel: providers.includes("vercel"),
    },
    coreFeatures: {
      attachments: plugins.has("attachment-uploads"),
      feedback: plugins.has("feedback"),
      followupSuggestions: plugins.has("followup-suggestions"),
      mcp: plugins.has("mcp"),
      projects: plugins.has("projects"),
    },
    gateway: gatewaySelection.definition.id,
    gatewaySelection,
    plan,
    storage,
    sandbox:
      selection.sandbox === undefined
        ? undefined
        : await resolveSandbox(selection.sandbox, targetDir),
    withElectron: plugins.has("desktop"),
  };
};

const configureCreate = async (
  options: Readonly<CreateOptions>,
  project: Readonly<ProjectTarget>,
  appearance: readonly string[]
): Promise<
  | { setup: CreateSetup; appearance: readonly string[] }
  | { agentOnly: InstallationSelection }
> => {
  const preset =
    options.installation !== undefined || options.appPreset !== undefined;
  const chooseStarter = !preset && !options.yes && options.app === undefined;
  const starter = chooseStarter
    ? await choose("Which interface should this agent have?", [
        { value: "chat", label: "Chat" },
        { value: "board", label: "Board" },
        { value: "none", label: "No UI · standalone agent" },
      ] as const)
    : options.app;
  const selection = preset
    ? readCreateInstallation({
        appPreset: options.appPreset,
        installation: options.installation,
        storageConfig: options.storageConfig,
      })
    : await createSelectionFromFlags(project.targetDir, {
        ...options,
        app: createOptionsSchema.shape.app.parse(starter),
      });
  if (selection.app?.kind === "none") {
    if (appearance.length > 0) {
      throw new Error("Choose an app to apply shadcn appearance options.");
    }
    if (options.yes || preset) {
      return { agentOnly: selection };
    }
    const reviewed = await promptCreateMenu(
      project,
      selection,
      [],
      async (draft) => {
        const selected = readCreateInstallation({
          installation: JSON.stringify(draft.selection),
        });
        return await Promise.resolve({ setup: selected, selection: selected });
      }
    );
    return { agentOnly: reviewed.setup };
  }
  if (preset) {
    if (!options.yes && selection.auth === undefined) {
      selection.auth = await promptAuth();
    }
    return {
      setup: await prepareCreateSetup(selection, project.targetDir),
      appearance,
    };
  }
  if (!options.yes) {
    return await promptCreateMenu(
      project,
      selection,
      appearance,
      async (draft) => {
        const setup = await prepareCreateSetup(
          draft.selection,
          project.targetDir,
          draft.useDefaultModelPicker
        );
        return { setup, selection: setup.plan.selection };
      }
    );
  }
  return {
    setup: await prepareCreateSetup(selection, project.targetDir, true),
    appearance,
  };
};

const scaffoldProject = async (
  project: Readonly<ProjectTarget>,
  packageManager: PackageManager,
  withElectron: boolean,
  shadcnArgs: readonly string[],
  app: "chat" | "board",
  recipe?: AgentRecipe
): Promise<void> => {
  await scaffoldNativeProject(
    project.targetDir,
    packageManager,
    shadcnArgs,
    recipe,
    app
  );
  if (withElectron) {
    await scaffoldElectron(project.targetDir, {
      packageManager,
      projectName: project.projectName,
    });
  }
};
const writeConfiguration = async (
  project: Readonly<ProjectTarget>,
  setup: ReadonlyInput<CreateSetup>
): Promise<void> => {
  const configSpinner = spinner("Writing app configuration…").start();
  try {
    const packageJsonPath = path.join(project.targetDir, "package.json");
    const packageJson = parseJsonObject(
      await readFile(packageJsonPath, "utf-8"),
      "Scaffold package.json"
    );
    packageJson.name = project.projectName;
    await writeFile(
      packageJsonPath,
      `${JSON.stringify(packageJson, null, JSON_INDENT)}\n`
    );
    await writeFile(
      path.join(project.targetDir, "chat.config.ts"),
      buildConfigTs({
        appName: project.appName,
        appPrefix: project.appPrefix,
        appUrl: project.appUrl,
        auth: setup.auth,
        coreFeatures: setup.coreFeatures,
        gateway: setup.gateway,
        gatewayDefaults: setup.gatewaySelection.definition.defaults,
      })
    );
    if (setup.plan.selection.app?.kind !== "board") {
      await writeAgentConfiguration(
        project.targetDir,
        setup.plan.selection.agent
      );
    }
    configSpinner.succeed("Configuration written.");
  } catch (error) {
    configSpinner.fail("Failed to write configuration.");
    throw error;
  }
};

const oxfmtCommandFor = (packageManager: PackageManager): string[] => {
  const commands: Record<PackageManager, string[]> = {
    bun: ["run"],
    npm: ["exec", "--"],
    pnpm: ["exec"],
    yarn: ["run"],
  };
  return commands[packageManager];
};

const installRegistryItems = async (
  packageManager: PackageManager,
  project: Readonly<ProjectTarget>,
  setup: ReadonlyInput<CreateSetup>,
  recipe?: AgentRecipe
): Promise<Awaited<ReturnType<typeof syncTools>>> => {
  const installSpinner = spinner("Installing app capabilities…").start();
  try {
    const { plan } = setup;
    let installedTools: Awaited<ReturnType<typeof syncTools>> = [];
    await installPlan(
      project.targetDir,
      plan,
      { fresh: true, managedTargets: [] },
      async (): Promise<void> => {
        await configureGatewayProvider(
          project.targetDir,
          setup.gatewaySelection
        );
        await configureStorageProvider(project.targetDir, setup.storage);
        if (setup.sandbox) {
          await configureSandboxProvider(project.targetDir, setup.sandbox);
        }
        installedTools = await syncTools(project.targetDir, {
          expected: plan.expected,
        });
        await syncPlugins(project.targetDir, {
          expected: plan.plugins.map((plugin) => plugin.id),
        });
      }
    );
    await runCommand(packageManager, ["install"], project.targetDir);
    await (recipe?.board
      ? Promise.all(
          recipe.board
            .filter((file) => file.path.startsWith("lib/db/migrations/"))
            .map(async (file) => {
              const target = path.join(project.targetDir, file.path);
              await mkdir(path.dirname(target), { recursive: true });
              await writeFile(target, file.content);
            })
        )
      : generateBaseline(project.targetDir, packageManager));
    await runCommand(
      packageManager,
      [
        ...oxfmtCommandFor(packageManager),
        "oxfmt",
        "--write",
        ".",
        "package.json",
        "chatjs/installed-dependencies.json",
      ],
      project.targetDir
    );
    await recordInstalledSource(project.targetDir, [
      ...plannedSourceTargets(plan),
      ...(await optionalDirectoryFiles(project.targetDir, "chatjs/core")),
      ...(await optionalDirectoryFiles(project.targetDir, "chatjs/providers")),
      "chat.config.ts",
      "chatjs/providers/gateway-defaults.ts",
      "chatjs/providers/storage-options.ts",
      ".env.example",
    ]);
    installSpinner.succeed("App capabilities installed.");
    return installedTools;
  } catch (error) {
    installSpinner.fail("Could not install the selected capabilities.");
    throw error;
  }
};

const printNextSteps = (
  packageManager: PackageManager,
  project: Readonly<ProjectTarget>,
  setup: ReadonlyInput<CreateSetup>,
  installedTools: ReadonlyInput<Awaited<ReturnType<typeof syncTools>>>,
  hasEveSetup: boolean
): void => {
  const envEntries = collectEnvChecklist({
    auth: setup.auth,
    coreFeatures: setup.coreFeatures,
    gateway: setup.gateway,
    gatewayRequirements: setup.gatewaySelection.definition.envRequirements,
    storageRequirements: setup.storage.definition.envRequirements,
    sandboxRequirements: setup.sandbox?.definition.envRequirements,
    installableToolEnvRequirements: [
      ...installedTools.flatMap((tool) => tool.envRequirements),
      ...setup.plan.plugins.flatMap((plugin) => plugin.envRequirements ?? []),
    ],
  });

  outro(`Created ${project.projectName}.`);
  logger.break();
  logger.info("Prepare your environment");
  logger.log(`  cd -- ${shellPath(project.displayPath)}`);
  logger.log("  cp .env.example .env.local");
  logger.break();
  logger.info("Fill in .env.local");
  logger.break();
  logger.log(formatEnvChecklist(envEntries));
  if (setup.plan.selection.app?.kind === "board") {
    logger.log(
      "  Generate a separate FACTORY_BOARD_SECRET for the local worker."
    );
    logger.log(
      "  Hosted Board uses the Board backend and scheduler selected at creation."
    );
  }
  if ((setup.plan.selection.channels?.length ?? 0) > 0) {
    logger.log("  Follow CHANNELS.md to connect your messaging providers.");
  }
  if (hasEveSetup) {
    const setupFile =
      setup.plan.selection.app?.kind === "board"
        ? "integrations/factory/chatjs/eve-setup.md"
        : "chatjs/eve-setup.md";
    logger.log(
      `  Follow ${setupFile} to connect the selected EVE capabilities.`
    );
  }
  logger.break();
  logger.info("Initialize the database and start the app");
  logger.log(`  ${packageManager} run setup`);
  logger.log(`  ${packageManager} run dev`);
  if (setup.withElectron) {
    logger.break();
    logger.info("Start the Electron app in a second terminal");
    logger.log(
      `  cd -- ${shellPath(path.join(project.displayPath, "electron"))}`
    );
    logger.log(`  ${packageManager} install`);
    logger.log(`  ${packageManager} run dev`);
  }
  logger.break();
  logger.info("Setup guide");
  logger.log("  https://www.chatjs.dev/docs/quickstart");
  logger.break();
};

const createProject = async (
  options: Readonly<CreateOptions>,
  shadcnArgs: readonly string[],
  recipe?: AgentRecipe
): Promise<void> => {
  const packageManager = launcherPackageManager();
  if (recipe && packageManager !== "bun") {
    throw new Error(
      "Replay this recipe with Bun so its frozen dependency lock is honored."
    );
  }
  if (!options.yes) {
    intro("Create ChatJS App");
  }
  const project = await promptProjectTarget(options);
  await ensureTargetEmpty(project.targetDir);
  if (typeof options.fromGit === "string" && options.fromGit !== "") {
    const selectionOptions = Object.entries(options).filter(
      ([key, value]: readonly [string, unknown]): boolean =>
        !["target", "fromGit", "yes"].includes(key) && value !== undefined
    );
    if (selectionOptions.length > EMPTY_SELECTION_COUNT) {
      throw new Error(
        "--from-git preserves the cloned application. Use chat-js add after cloning to change installed tools; selection flags apply only to fresh scaffolds."
      );
    }
    await scaffoldFromGit(options.fromGit, project.targetDir);
    outro(`Cloned ${project.projectName}.`);
    logger.log(`  cd -- ${shellPath(project.displayPath)}`);
    logger.info("Follow the repository’s setup instructions.");
    return;
  }
  const configured = await configureCreate(options, project, shadcnArgs);
  if ("agentOnly" in configured) {
    const selection = configured.agentOnly;
    await createStagedProject(project.targetDir, async (stage) => {
      await scaffoldAgentProject(stage, project.projectName);
      if (recipe) {
        await Promise.all(
          recipe.native.map(async (file) => {
            await writeFile(path.join(stage, file.path), file.content);
          })
        );
      }
      if (selection.agent) {
        await writeNativeAgentConfiguration(stage, selection.agent);
      }
      await installProjectChannels(
        stage,
        selection.channels ?? [],
        packageManager,
        "agent"
      );
      await runCommand(
        packageManager,
        recipe ? ["install", "--frozen-lockfile"] : ["install"],
        stage
      );
      const eve = await installEveIntegrations(
        stage,
        selection.eve ?? [],
        packageManager,
        recipe?.eve,
        selection.eveRegistries
      );
      if (packageManager === "bun") {
        await writeAgentRecipe(stage, {
          selection,
          eve,
          appearance: [],
          capabilities: [],
        });
      }
    });
    outro(`Created agent ${project.projectName}.`);
    logger.log(`  cd -- ${shellPath(project.displayPath)}`);
    if ((selection.channels?.length ?? 0) > 0) {
      logger.log("  Follow CHANNELS.md to connect your messaging providers.");
    }
    if ((selection.eve?.length ?? 0) > 0) {
      logger.log(
        "  Follow chatjs/eve-setup.md to configure your selected EVE capabilities."
      );
    }
    logger.log(`  ${packageManager} run dev`);
    return;
  }
  const { setup, appearance } = configured;
  const { app } = setup.plan.selection;
  const board = app?.kind === "board" ? app : undefined;
  if (board && packageManager !== "bun") {
    throw new Error(
      "Create a Board with Bun so its worker lockfile is honored."
    );
  }
  logger.break();
  logger.info(`Creating ${project.projectName}…`);
  const { installedTools, hasEveSetup } = await createStagedProject(
    project.targetDir,
    async (stage) => {
      const stagedProject = { ...project, targetDir: stage };
      await scaffoldProject(
        stagedProject,
        packageManager,
        setup.withElectron,
        appearance,
        board ? "board" : "chat",
        recipe
      );
      // Resolve only after native init has selected the actual library.
      setup.plan = await planInstallation(stage, setup.plan.selection, {
        fresh: true,
      });
      await writeConfiguration(stagedProject, setup);
      if (board) {
        await configureBoardApplication(
          stage,
          board,
          recipe,
          setup.plan.selection.channels?.includes("slack") ?? false
        );
      }
      if (!board) {
        await installProjectChannels(
          stage,
          setup.plan.selection.channels ?? [],
          packageManager,
          "chat"
        );
      }
      const installed = await installRegistryItems(
        packageManager,
        stagedProject,
        setup,
        recipe
      );
      const items = setup.plan.selection.eve ?? [];
      const registries = setup.plan.selection.eveRegistries ?? {};
      const eve = board
        ? await configureBoardWorker(
            stage,
            setup.plan.selection.agent,
            items,
            registries,
            setup.plan.selection.channels ?? [],
            recipe
          )
        : await installEveIntegrations(
            stage,
            items,
            packageManager,
            recipe?.eve,
            registries
          );

      if (recipe) {
        const lockfile = recipe.native.find((file) => file.path === "bun.lock");
        if (!lockfile) {
          throw new Error("Recipe is missing its dependency lock.");
        }
        await writeFile(path.join(stage, "bun.lock"), lockfile.content);
        await runCommand("bun", ["install", "--frozen-lockfile"], stage);
      }
      if (packageManager === "bun") {
        await writeAgentRecipe(stage, {
          selection: setup.plan.selection,
          appearance: [...appearance],
          capabilities: setup.plan.resolvedItems,
          eve,
        });
        await runCommand(
          "bun",
          ["run", "oxfmt", "--write", "chatjs/agent-recipe.json"],
          stage
        );
      }
      return { installedTools: installed, hasEveSetup: eve.length > 0 };
    }
  );
  printNextSteps(packageManager, project, setup, installedTools, hasEveSetup);
};

export const create = selectionCommand("create")
  .option(
    "--app <app>",
    "Choose a UI starter (chat, board) or create a standalone EVE agent (none)"
  )
  .option("--app-preset <code>", "App preset code; bypasses feature defaults")
  .option(
    "--recipe <path>",
    "replay a saved Agent recipe with frozen capabilities and dependencies"
  )
  .option(
    "--installation <json>",
    "complete JSON selection; bypasses feature defaults"
  )
  .description("scaffold a new ChatJS application")
  .argument("[directory]", "target directory for the project")
  .argument("[shadcn-options...]", "native shadcn options after --")
  .option("-y, --yes", "skip prompts and use defaults", false)
  .option(
    "--from-git <url>",
    "clone from a git repository instead of the built-in scaffold"
  )
  .action(
    async (
      _directory: unknown,
      _shadcnOptions: unknown,
      opts: Readonly<Record<string, unknown>>,
      command: Readonly<Command>
    ): Promise<void> => {
      try {
        const { target, shadcnArgs } = createShadcnArguments(command);
        const options = {
          ...createOptionsSchema.parse({ target, ...opts }),
          ...parseCreateFlags(opts),
        };
        if (options.recipe !== undefined) {
          const conflicts = Object.entries(options).filter(
            ([key, value]) =>
              !["recipe", "target", "yes"].includes(key) && value !== undefined
          );
          if (conflicts.length > 0 || shadcnArgs.length > 0) {
            throw new Error(
              "--recipe cannot be combined with selection or appearance options. Edit the builder choices and generate a new recipe for an upgrade."
            );
          }
          const recipe = parseAgentRecipe(
            JSON.parse(await readFile(path.resolve(options.recipe), "utf-8"))
          );
          await registryResolution.run(
            new Map(
              recipe.capabilities.map(({ source, item }) => [source, item])
            ),
            async () => {
              await createProject(
                {
                  target,
                  yes: options.yes,
                  installation: JSON.stringify(recipe.selection),
                },
                recipe.appearance,
                recipe
              );
            }
          );
          return;
        }
        assertExclusiveInstallation(options);
        assertCreateShadcnReady(shadcnArgs, options.fromGit);
        await createProject(options, shadcnArgs);
      } catch (error) {
        handleError(error);
      }
    }
  );
