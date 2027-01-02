import { agentPresetIds } from "../../../registry/agent-presets";
import type { WebApplicationId } from "../../../registry/applications";
import { applications, applicationIds } from "../../../registry/applications";
import {
  selectionCommand,
  parseCreateFlags,
} from "#cli/helpers/selection-options";
import type { CreateSelectionFlags } from "#cli/helpers/selection-options";
import { defaultAuthProviders } from "../../../registry/installation";
import {
  installWorker,
  planApplication,
  prepareWorker,
  installMigrations,
} from "#cli/helpers/application-assembly";
import { registryResolution } from "#cli/registry/resolution-context";
import {
  fingerprintHost,
  readPortableAgent,
  installPortableAgent,
} from "#cli/helpers/portable-agent";
import { bindPrivateMemory } from "#cli/helpers/private-memory";
import { parseAgentRecipe, writeAgentRecipe } from "#cli/helpers/agent-recipe";
import type { AgentRecipe } from "#cli/helpers/agent-recipe";
import {
  readCreateInstallation,
  assertExclusiveInstallation,
} from "#cli/helpers/create-installation";
import { optionalDirectoryFiles } from "#cli/utils/installation-files";
import type { WebAssembly } from "#cli/helpers/application-assembly";
import { recordInstalledSource } from "#cli/utils/source-receipt";
import { scaffoldNativeProject } from "#cli/helpers/native-scaffold";
import { createStagedProject } from "#cli/helpers/staged-project";
import {
  createSelectionFromFlags,
  promptCreateMenu,
} from "#cli/helpers/create-menu";
import { resolveInfrastructure } from "../../../registry/infrastructure";
import { writeProjectHosting } from "#cli/helpers/project-hosting";
import { resolveStorage } from "#cli/registry/storage";
import type { InstallationSelection } from "../../../registry/installation";
import type { AuthProvider, PackageManager } from "#cli/types";
import { configureSandboxProvider } from "#cli/helpers/sandbox-provider";
import { resolveSandbox } from "#cli/registry/sandboxes";
import { installPlan, plannedSourceTargets } from "#cli/utils/install-plan";
import { intro, outro } from "@clack/prompts";
import { choose, promptAuth, promptProjectName } from "#cli/helpers/prompts";
import { readFile, writeFile } from "node:fs/promises";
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
import { checkWorkerFiles, syncTools } from "#cli/utils/sync-tools";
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
  app: z.enum(applicationIds).optional(),
  agentPreset: z.enum(agentPresetIds).optional(),
  projectTemplate: z.literal("factory").optional(),
  appPreset: z.string().optional(),
  installation: z.string().optional(),
  fromGit: z.string().optional(),
  fromAgent: z.string().min(1).optional(),
  target: z.string().optional(),
  yes: z.boolean(),
});

type CreateOptions = z.infer<typeof createOptionsSchema> & CreateSelectionFlags;

interface CreateSetup {
  auth: Record<AuthProvider, boolean>;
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
    await resolveStorage(
      selection.storage?.source ??
        resolveInfrastructure(selection).storage ??
        "memory",
      targetDir
    ),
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
        useDefaultModelPicker &&
        applications[selection.app?.kind ?? "chat"].modelPicker,
    }
  );
  const gatewaySelection = await resolveGateway(
    selection.gateway ?? "vercel",
    targetDir
  );
  const providers: readonly AuthProvider[] =
    selection.auth ?? defaultAuthProviders;
  return {
    auth: {
      github: providers.includes("github"),
      google: providers.includes("google"),
      vercel: providers.includes("vercel"),
    },
    gateway: gatewaySelection.definition.id,
    gatewaySelection,
    plan,
    storage,
    sandbox:
      selection.sandbox === undefined
        ? undefined
        : await resolveSandbox(selection.sandbox, targetDir),
    withElectron: selection.targets?.includes("electron") ?? false,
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
  const chooseStarter =
    !preset &&
    !options.projectTemplate &&
    !options.yes &&
    options.app === undefined;
  const starter = chooseStarter
    ? await choose(
        "Which interface should this agent have?",
        applicationIds.map((value) => ({
          value,
          label: applications[value].label,
        }))
      )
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
  // An imported agent already owns its model, defaults and approval policy.
  const skipAgentMenu = preset || options.fromAgent !== undefined;
  if (!applications[selection.app?.kind ?? "chat"].web) {
    if (appearance.length > 0) {
      throw new Error("Choose an app to apply shadcn appearance options.");
    }
    if (options.yes || skipAgentMenu) {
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
  if (skipAgentMenu) {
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
        return {
          setup,
          selection: setup.plan.selection,
          targetPlugins: setup.plan.targetPlugins,
        };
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
  app: WebApplicationId,
  channelOnly: boolean,
  recipe?: AgentRecipe
): Promise<void> => {
  await scaffoldNativeProject(
    project.targetDir,
    packageManager,
    shadcnArgs,
    recipe,
    app,
    channelOnly
  );
  if (withElectron) {
    await scaffoldElectron(project.targetDir, {
      app,
      packageManager,
      projectName: project.projectName,
    });
  }
};
const writeConfiguration = async (
  project: Readonly<ProjectTarget>,
  setup: CreateSetup,
  web: WebAssembly,
  recipe?: AgentRecipe
): Promise<void> => {
  const configSpinner = spinner("Writing app configuration…").start();
  try {
    const packageJsonPath = path.join(project.targetDir, "package.json");
    const packageJson = parseJsonObject(
      await readFile(packageJsonPath, "utf-8"),
      "Scaffold package.json"
    );
    packageJson.name = project.projectName;
    const { kind, ...settings } = setup.plan.selection.app ?? {
      kind: web.product,
    };
    // The recipe records the original choices. Only the authored policy controls model access.
    if ("modelIds" in settings) {
      delete settings.modelIds;
    }
    packageJson.chatjs = {
      app: kind,
      ...settings,
      ...(kind === "board" && {
        hosting: resolveInfrastructure(setup.plan.selection).target,
      }),
    };
    await writeFile(
      packageJsonPath,
      `${JSON.stringify(packageJson, null, JSON_INDENT)}\n`
    );
    const app = buildConfigTs({
      product: web.product,
      appName: project.appName,
      appPrefix: project.appPrefix,
      auth: setup.auth,
      restrictedAccess: setup.plan.selection.restrictAccess === true,
    });
    await web.configure({
      cwd: project.targetDir,
      selection: setup.plan.selection,
      recipe,
      app,
    });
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
  web: WebAssembly,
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
          app: web.product,
          expected: plan.plugins.map((plugin) => plugin.id),
        });
      }
    );
    await runCommand(packageManager, ["install"], project.targetDir);
    await installMigrations(project.targetDir, packageManager, web, recipe);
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
      "app.config.ts",
      "lib/model-policy.ts",
      "chatjs/providers/gateway-defaults.ts",
      "chatjs/providers/storage-options.ts",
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
  const infrastructure = resolveInfrastructure(
    setup.plan.selection,
    setup.plan.targetPlugins
  );
  const envEntries = collectEnvChecklist({
    infrastructure,
    auth: setup.auth,
    gateway: setup.gateway,
    gatewayRequirements: setup.gatewaySelection.definition.envRequirements,
    storageRequirements: setup.storage.definition.envRequirements,
    sandboxRequirements: setup.sandbox?.definition.envRequirements,
    itemRequirements: [
      ...(infrastructure.workflows === "external"
        ? []
        : installedTools.flatMap((tool) => tool.envRequirements)),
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
  const kind = setup.plan.selection.app?.kind ?? "chat";
  const application = applications[kind];
  for (const instruction of application.setup) {
    logger.log(`  ${instruction}`);
  }
  if ((setup.plan.selection.channels?.length ?? 0) > 0) {
    logger.log("  Follow CHANNELS.md to connect your messaging providers.");
  }
  if (hasEveSetup) {
    const setupFile = "chatjs/eve-setup.md";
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
  logger.log(`  https://www.chatjs.dev/docs/core/${kind}`);
  logger.break();
};

const sourceForCreation = async (
  options: Readonly<CreateOptions>,
  packageManager: PackageManager,
  targetDir: string,
  recipe?: AgentRecipe
) => {
  if (
    options.fromAgent !== undefined &&
    (packageManager !== "bun" ||
      options.agentPreset ||
      options.agentConfig ||
      options.projectTemplate ||
      options.disabledDefaultTool)
  ) {
    throw new Error(
      "Use Bun for --from-agent and keep agent defaults in the source project. Choose app, channels and hosting separately."
    );
  }
  if (options.fromAgent !== undefined) {
    const relative = path.relative(options.fromAgent, targetDir);
    if (!relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
      throw new Error("Choose a destination outside the source agent project.");
    }
  }
  const source =
    options.fromAgent === undefined
      ? undefined
      : await readPortableAgent(options.fromAgent);
  if (recipe && recipe.portable?.digest !== source?.digest) {
    throw new Error(
      "Replay this recipe with the unchanged original --from-agent directory. Agent source is never embedded in a recipe."
    );
  }
  if (!source) {
    return { input: options, source };
  }
  // Executable agent policy always comes from the verified local source.
  const input = recipe
    ? {
        ...options,
        installation: JSON.stringify({
          ...recipe.selection,
          agent: source.selection,
        }),
      }
    : { ...options, agentConfig: source.selection };
  return { input, source };
};

const validateSource = (
  source: Awaited<ReturnType<typeof readPortableAgent>>,
  plan: ReturnType<typeof planApplication>
) => {
  if (plan.infrastructure.channelOnly) {
    throw new Error(
      "Use --from-agent in the worker project or create Board without --connect-agent."
    );
  }
  if (source.interactive && !plan.descriptor.interactiveApproval) {
    throw new Error(
      `${plan.descriptor.label} runs unattended. Use a policy with explicit non-interactive decisions or choose a starter that supports user approval.`
    );
  }
};

const finalizeAgent = async (
  stage: string,
  web: boolean,
  source: Awaited<ReturnType<typeof readPortableAgent>> | undefined,
  host: Set<string>,
  setup?: CreateSetup
): Promise<AgentRecipe["portable"]> => {
  if (source) {
    return await installPortableAgent(stage, source, web);
  }
  await bindPrivateMemory(stage, web);
  if (setup && host.size > 0) {
    for (const file of plannedSourceTargets(setup.plan)) {
      if (file.startsWith("agent/")) {
        host.add(file);
      }
    }
  }
  return host.size > 0
    ? { host: await fingerprintHost(stage, host) }
    : undefined;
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
  const { input, source } = await sourceForCreation(
    options,
    packageManager,
    project.targetDir,
    recipe
  );
  const configured = await configureCreate(input, project, shadcnArgs);
  const selection =
    "agentOnly" in configured
      ? configured.agentOnly
      : configured.setup.plan.selection;
  const application = applications[selection.app?.kind ?? "chat"];
  const initial = planApplication(selection, packageManager);
  if (source) {
    validateSource(source, initial);
  }
  logger.break();
  logger.info(`Creating ${project.projectName}…`);
  const { installedTools, hasEveSetup } = await createStagedProject(
    project.targetDir,
    async (stage) => {
      const stagedProject = { ...project, targetDir: stage };
      let installed: Awaited<ReturnType<typeof syncTools>> = [];
      let plan = initial;
      if ("agentOnly" in configured) {
        if (!plan.assembly.scaffold) {
          throw new Error("Missing standalone scaffold.");
        }
        await plan.assembly.scaffold(
          { cwd: stage, selection, recipe },
          project.projectName
        );
      } else {
        const { setup, appearance } = configured;
        const { web } = plan.assembly;
        if (!web) {
          throw new Error("Missing web application adapter.");
        }
        await scaffoldProject(
          stagedProject,
          packageManager,
          setup.withElectron,
          appearance,
          web.product,
          plan.infrastructure.channelOnly,
          recipe
        );
        // Native init chooses the actual component library before final resolution.
        setup.plan = await planInstallation(stage, selection, { fresh: true });
        plan = planApplication(setup.plan.selection, packageManager);
        await writeConfiguration(stagedProject, setup, web, recipe);
      }
      const host = await prepareWorker(stage, plan, recipe);
      const webSetup = "setup" in configured ? configured.setup : undefined;
      if (webSetup && plan.assembly.web) {
        installed = await installRegistryItems(
          packageManager,
          stagedProject,
          webSetup,
          plan.assembly.web,
          recipe
        );
      }
      await writeProjectHosting(
        stage,
        plan.selection,
        webSetup?.plan.targetPlugins
      );
      const eve = await installWorker(stage, plan, recipe);
      if (webSetup) {
        // Hosting and native integrations finish the sample after registry installation.
        await recordInstalledSource(stage, [".env.example"]);
        await checkWorkerFiles(
          stage,
          webSetup.plan.targetPlugins.flatMap(({ nativeTool }) =>
            nativeTool ? [nativeTool] : []
          )
        );
      }
      const portable = await finalizeAgent(
        stage,
        application.web,
        source,
        host,
        webSetup
      );
      if (recipe && webSetup) {
        const lockfile = recipe.native.find((file) => file.path === "bun.lock");
        if (!lockfile) {
          throw new Error("Recipe is missing its dependency lock.");
        }
        await writeFile(path.join(stage, "bun.lock"), lockfile.content);
        await runCommand("bun", ["install", "--frozen-lockfile"], stage);
      }
      if (packageManager === "bun") {
        await writeAgentRecipe(stage, {
          selection: source
            ? { ...plan.selection, agent: undefined }
            : plan.selection,
          portable,
          appearance:
            "appearance" in configured ? [...configured.appearance] : [],
          capabilities: webSetup?.plan.resolvedItems ?? [],
          eve,
        });
        if (webSetup) {
          await runCommand(
            "bun",
            ["run", "oxfmt", "--write", "chatjs/agent-recipe.json"],
            stage
          );
        }
      }
      return { installedTools: installed, hasEveSetup: eve.length > 0 };
    }
  );
  if ("agentOnly" in configured) {
    outro(`Created agent ${project.projectName}.`);
    logger.log(`  cd -- ${shellPath(project.displayPath)}`);
    if ((selection.channels?.length ?? 0) > 0) {
      logger.log("  Follow CHANNELS.md to connect your messaging providers.");
    }
    if (hasEveSetup) {
      logger.log(
        "  Follow chatjs/eve-setup.md to configure your selected EVE capabilities."
      );
    }
    logger.log("  Follow HOSTING.md for runtime and workflow setup.");
    if (resolveInfrastructure(selection).workflows === "postgres") {
      logger.log(
        `  Set WORKFLOW_POSTGRES_URL and run ${packageManager} run db:migrate`
      );
    }
    logger.log(`  ${packageManager} run dev`);
    return;
  }
  logger.log("  Follow HOSTING.md for deployment and database setup.");
  printNextSteps(
    packageManager,
    project,
    configured.setup,
    installedTools,
    hasEveSetup
  );
};

export const create = selectionCommand("create")
  .option(
    "--from-agent <directory>",
    "assemble a fresh project around a local EVE agent (Bun)"
  )
  .option("--app <app>", `Choose a starter (${applicationIds.join(", ")})`)
  .option(
    "--agent-preset <name>",
    "Start with general, coding or research capabilities"
  )
  .option("--project-template <name>", "Start with the Board project (factory)")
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
              !["recipe", "fromAgent", "target", "yes"].includes(key) &&
              value !== undefined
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
                  fromAgent: options.fromAgent,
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
