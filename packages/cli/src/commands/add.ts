import { preflight } from "#cli/utils/preflight";
import { lockInstallation } from "#cli/utils/installation-files";
import {
  checkHostImports,
  checkInstalledUpgrade,
  reviewPluginUpgrade,
} from "#cli/utils/plugin-upgrade";
import { warnMissingPluginMounts } from "#cli/utils/plugin-mounts";
import {
  projectDirectory,
  dryRun,
  skipConfirmation,
} from "#cli/helpers/project-options";
import {
  installationActivation,
  formatActivation,
} from "#cli/utils/installation-activation";
import {
  addProviderKeys,
  createCatalog,
} from "../../../registry/create-catalog";
import { existsSync } from "node:fs";
import {
  desktopCompanionTargets,
  needsDesktopCompanion,
} from "#cli/helpers/desktop-companion";
import { scaffoldElectron } from "#cli/helpers/scaffold";
import { assertUiCompatibility } from "#cli/utils/ui-compatibility";
import { readInstalledPlugins } from "#cli/utils/installed-plugins";
import { configureSandboxProvider } from "#cli/helpers/sandbox-provider";
import { resolveSandbox } from "#cli/registry/sandboxes";
import { access, writeFile } from "node:fs/promises";
import { syncPlugins } from "#cli/utils/sync-plugins";
import {
  configureStorageProvider,
  applyStorageOptions,
  readInstalledStorageOptions,
} from "#cli/helpers/storage-provider";
import { confirm, isCancel, log } from "@clack/prompts";
import {
  selectionCommand,
  parseAddFlags,
} from "#cli/helpers/selection-options";
import type { AddSelectionFlags } from "#cli/helpers/selection-options";
import {
  canPickItems,
  promptAddSelection,
} from "#cli/helpers/project-selection";
import { configureGatewayProvider } from "#cli/helpers/gateway-provider";
import { gatewayConfigEdit } from "#cli/utils/provider-config";
import { handleError } from "#cli/utils/handle-error";
import { inferPackageManager } from "#cli/utils/get-package-manager";
import { installPlan, replacesSharedSource } from "#cli/utils/install-plan";
import path from "node:path";
import { planInstallation } from "#cli/utils/installation-plan";
import { resolveGateway } from "#cli/registry/gateways";
import { resolveStorage } from "#cli/registry/storage";
import { runCommand } from "#cli/utils/run-command";
import { readInstalledTools, syncTools } from "#cli/utils/sync-tools";
import { itemAddress } from "#cli/registry/shadcn";
import { exportManualInstallation } from "#cli/utils/manual-installation";

type ReadonlyNative<Value> = Value extends (
  ...args: readonly never[]
) => unknown
  ? Value
  : Value extends object
    ? { readonly [Key in keyof Value]: ReadonlyNative<Value[Key]> }
    : Value;

type InstallationPlan = Awaited<ReturnType<typeof planInstallation>>;
type RegistryItemInput = ReadonlyNative<InstallationPlan["items"][number]>;
type ProviderChangeInput = ReadonlyNative<
  InstallationPlan["providerChanges"][number]
>;
type PluginInput = ReadonlyNative<InstallationPlan["plugins"][number]>;

interface AddOptions extends AddSelectionFlags {
  readonly replace?: boolean;
}
interface AddOperationOptions {
  readonly replace?: boolean;
  readonly cwd: string;
  readonly yes: boolean;
  readonly overwrite: boolean;
  readonly upgrade?: string;
  readonly filesOnly: boolean;
  readonly dryRun: boolean;
}

type AddCommandOptions = AddOptions & AddOperationOptions;

interface AddSetup {
  reviewedReceipt?: Readonly<Record<string, string>>;
  verifyOwnership?: () => Promise<void>;
  configEdit: string | undefined;
  gatewayChange: boolean;
  keepStorageOptions: boolean;
  plan: InstallationPlan;
  selectedSandbox: Awaited<ReturnType<typeof resolveSandbox>> | undefined;
  selectedGateway: Awaited<ReturnType<typeof resolveGateway>> | undefined;
  selectedStorage: Awaited<ReturnType<typeof resolveStorage>> | undefined;
}

const EMPTY_SELECTION_COUNT = 0;

const hasProviderKind = (
  metadata: unknown,
  kind: "gateway" | "storage" | "sandbox"
): boolean =>
  typeof metadata === "object" &&
  metadata !== null &&
  "kind" in metadata &&
  metadata.kind === kind;

const hasNonEmptyValue = (value: string | null | undefined): value is string =>
  typeof value === "string" && value !== "";

const selectedSandboxForPlan = async (
  cwd: string,
  plan: ReadonlyNative<InstallationPlan>,
  sandbox: Awaited<ReturnType<typeof resolveSandbox>> | undefined
) => {
  const sandboxItem = plan.items.find((item: RegistryItemInput) =>
    hasProviderKind(item.meta?.chatjs, "sandbox")
  );
  const selectedSandbox =
    sandbox ??
    (sandboxItem
      ? await resolveSandbox(plan.sources[plan.items.indexOf(sandboxItem)], cwd)
      : undefined);
  return selectedSandbox;
};

const providerSources = (options: AddSelectionFlags): string[] =>
  addProviderKeys.flatMap((key) => {
    const address = options[key];
    return address === undefined
      ? []
      : [itemAddress(address, createCatalog[key].source)];
  });

const validateAddSelection = (
  items: readonly string[],
  options: AddOptions
): void => {
  if (
    items.length === EMPTY_SELECTION_COUNT &&
    (options.plugin?.length ?? 0) === 0 &&
    providerSources(options).length === 0
  ) {
    throw new Error(
      "Select at least one tool, plugin, gateway, sandbox or storage provider."
    );
  }
  if (
    options.storageConfig !== undefined &&
    !hasNonEmptyValue(options.storageProvider)
  ) {
    throw new Error("--storage-config requires --storage-provider.");
  }
};

const prepareAdd = async (
  cwd: string,
  items: readonly string[],
  options: AddCommandOptions
): Promise<AddSetup> => {
  validateAddSelection(items, options);
  const sandbox = hasNonEmptyValue(options.sandboxProvider)
    ? await resolveSandbox(options.sandboxProvider, cwd)
    : undefined;
  const gateway = hasNonEmptyValue(options.gateway)
    ? await resolveGateway(options.gateway, cwd)
    : undefined;
  const storage = hasNonEmptyValue(options.storageProvider)
    ? await resolveStorage(options.storageProvider, cwd)
    : undefined;
  const plan = await planInstallation(
    cwd,
    {
      plugins: options.plugin ?? [],
      gateway: gateway?.source,
      sandbox: sandbox?.source,
      storage: storage
        ? { options: options.storageConfig ?? {}, source: storage.source }
        : undefined,
      tools: [],
    },
    { items, replace: options.replace, upgrade: options.upgrade }
  );
  // Provider registry URLs supplied positionally still receive normal ChatJS configuration.
  const gatewayItem = plan.items.find((item: RegistryItemInput): boolean =>
    hasProviderKind(item.meta?.chatjs, "gateway")
  );
  const storageItem = plan.items.find((item: RegistryItemInput): boolean =>
    hasProviderKind(item.meta?.chatjs, "storage")
  );
  const selectedSandbox = await selectedSandboxForPlan(cwd, plan, sandbox);
  const selectedGateway =
    gateway ??
    (gatewayItem
      ? await resolveGateway(plan.sources[plan.items.indexOf(gatewayItem)], cwd)
      : undefined);
  const selectedStorage =
    storage ??
    (storageItem
      ? await resolveStorage(plan.sources[plan.items.indexOf(storageItem)], cwd)
      : undefined);
  const gatewayChange = plan.providerChanges.some(
    ({ kind, previous, next }: ProviderChangeInput) =>
      kind === "gateway" && hasNonEmptyValue(previous) && previous !== next
  );
  const sameStorage = plan.providerChanges.some(
    ({ kind, previous, next }: ProviderChangeInput) =>
      kind === "storage" && previous === next
  );
  const keepStorageOptions = sameStorage && options.storageConfig === undefined;
  if (selectedStorage && !keepStorageOptions) {
    applyStorageOptions(selectedStorage, {
      ...(sameStorage ? await readInstalledStorageOptions(cwd) : {}),
      ...options.storageConfig,
    });
  }
  const configEdit =
    gatewayChange && selectedGateway
      ? await gatewayConfigEdit(cwd, selectedGateway)
      : undefined;

  return {
    configEdit,
    gatewayChange,
    keepStorageOptions,
    plan,
    selectedGateway,
    selectedSandbox,
    selectedStorage,
  };
};

const printSetupRequirements = (setup: ReadonlyNative<AddSetup>): void => {
  const { plan, selectedGateway, selectedStorage, selectedSandbox } = setup;
  for (const plugin of plan.plugins) {
    log.info(
      `Installed plugin ${plugin.id}. Remove it with chat-js remove --plugin ${plugin.id}`
    );
  }
  const requirements = [
    ...plan.expected.flatMap(
      (item: ReadonlyNative<AddSetup["plan"]["expected"][number]>) =>
        item.envRequirements
    ),
    ...plan.plugins.flatMap(
      (plugin: PluginInput) => plugin.envRequirements ?? []
    ),
    ...(selectedGateway?.definition.envRequirements ?? []),
    ...(selectedSandbox?.definition.envRequirements ?? []),
    ...(setup.keepStorageOptions
      ? []
      : (selectedStorage?.definition.envRequirements ?? [])),
  ];
  for (const requirement of requirements) {
    log.info(
      `Required: ${requirement.options.map((option: readonly string[]): string => option.join(" + ")).join(" or ")}`
    );
  }
  if (
    plan.plugins.some(
      (plugin: PluginInput): boolean =>
        (plugin.databaseSchemas?.length ?? 0) > 0
    )
  ) {
    log.info(
      "Database schema added. Run your db:generate script and review the SQL before running setup or db:migrate."
    );
  }
};

const prepareDesktopCompanion = async (
  cwd: string,
  plugins: readonly PluginInput[]
) => {
  const enabled = needsDesktopCompanion(plugins);
  const manager = inferPackageManager(cwd);
  const manifest = "electron/package.json";
  if (enabled) {
    await preflight(cwd, [manifest]);
  }
  const targets =
    enabled && !existsSync(path.join(cwd, manifest))
      ? await desktopCompanionTargets(manager)
      : [];
  if (targets.length) {
    await preflight(cwd, targets);
  }
  const collision = targets.find((file) => existsSync(path.join(cwd, file)));
  if (collision !== undefined) {
    throw new Error(
      `Cannot scaffold Electron over existing ${collision}. Move it before adding Desktop.`
    );
  }
  return {
    targets,
    print: () => {
      if (enabled) {
        log.info(
          `Run the web app first, then: cd electron && ${manager} install && ${manager} run dev`
        );
      }
    },
    rollbackTargets: targets.length ? ["tsconfig.json"] : [],
    install: async () => {
      if (targets.length) {
        await scaffoldElectron(cwd, {
          packageManager: manager,
          projectName: path.basename(cwd),
          reuseDirectory: true,
        });
      }
    },
  };
};

const exportAddSelection = async (
  cwd: string,
  items: readonly string[],
  options: AddCommandOptions
): Promise<void> => {
  validateAddSelection(items, options);
  if (
    options.overwrite ||
    options.replace === true ||
    options.storageConfig !== undefined
  ) {
    throw new Error(
      "--files-only does not replace source or configure providers. Omit --overwrite, --replace and --storage-config; configure the exported source manually."
    );
  }
  const sources = [
    ...items.map((item) => itemAddress(item, "tool")),
    ...providerSources(options),
  ];
  const plugins = (options.plugin ?? []).map((id) => itemAddress(id, "tool"));
  const output = await exportManualInstallation(
    cwd,
    [...sources, ...plugins],
    plugins
  );
  log.success(`Source exported to ${output}`);
  log.info(
    "Nothing was installed or registered. Follow the bundle's README.md and manifest.json to connect the source manually."
  );
};

const reportAddError = (error: unknown, filesOnly: boolean): never => {
  if (!filesOnly) {
    log.info(
      "For manual connection, retry the same selection with --files-only (omit --upgrade, --replace, --overwrite and --storage-config). This exports source and instructions without changing app code or generated registrations."
    );
  }
  handleError(error);
};

const logReplacementPlan = ({
  plan,
  gatewayChange,
}: Readonly<AddSetup>): void => {
  for (const { previous, next } of plan.replacements) {
    log.info(
      `Replace ${previous.slot}: ${previous.id} → ${next.id}. Retire only ${previous.id}'s source; retain unrelated installations and editable UI order.`
    );
  }
  for (const { kind, previous, next } of plan.providerChanges) {
    if (hasNonEmptyValue(previous) && previous !== next) {
      log.info(
        `Replace ${kind}: ${previous} → ${next}. Update provider source and environment requirements.`
      );
    }
  }
  if (gatewayChange) {
    log.info(
      "Preserving model IDs and other runtime configuration in agent.config.ts. Review your model IDs and configure credentials for the new gateway."
    );
  }
};

const logInstallationActivation = (
  items: readonly RegistryItemInput[]
): void => {
  for (const item of items) {
    const explicitPaths = (item.files ?? []).flatMap((file) =>
      file.target?.startsWith("~/") === true ? [file.target.slice(2)] : []
    );
    const inventory = installationActivation(item.meta?.chatjs, explicitPaths);
    log.info(`${item.name}:\n${formatActivation(inventory)}`);
    const inferred = (item.files ?? []).filter(
      (file) => file.target?.startsWith("~/") !== true
    );
    if (inferred.length) {
      log.info(
        `  Destinations resolved by shadcn (not classified here): ${inferred.map((file) => file.path).join(", ")}`
      );
    }
  }
  log.info(
    "Native entry points follow framework path conventions. Composition files are preserved; schema registration does not apply migrations."
  );
};

const validateAddOptions = (
  raw: AddOperationOptions,
  input: readonly string[],
  flags: AddSelectionFlags
): void => {
  if (raw.filesOnly && raw.dryRun) {
    throw new Error("Choose --files-only or --dry-run.");
  }
  if (
    raw.upgrade !== undefined &&
    (raw.filesOnly ||
      raw.overwrite ||
      raw.replace === true ||
      input.length !== 1 ||
      Object.keys(flags).length)
  ) {
    throw new Error(
      "Use add <source> --upgrade <installed-id> alone, optionally with --dry-run or --yes."
    );
  }
};
const reviewAdd = async (
  cwd: string,
  setup: AddSetup,
  options: AddCommandOptions
): Promise<boolean> => {
  if (options.upgrade === undefined) {
    await checkHostImports(
      cwd,
      setup.plan,
      options.overwrite || replacesSharedSource(setup.plan)
    );
    return true;
  }
  const reviewed = await reviewPluginUpgrade(
    cwd,
    setup.plan,
    options.upgrade,
    (line) => {
      process.stdout.write(`${line}\n`);
    }
  );
  setup.plan = reviewed;
  setup.reviewedReceipt = reviewed.reviewedReceipt;
  setup.verifyOwnership = reviewed.verifyOwnership;
  if ((setup.plan.items[0]?.files?.length ?? 0) === 0) {
    log.info("Plugin source is already current.");
    return false;
  }
  return true;
};
export const add = selectionCommand("add")
  .description(
    "install registry tools/plugins/providers and compose their ChatJS registrations"
  )
  .argument(
    "[items...]",
    "tool/plugin names or native shadcn registry addresses"
  )
  .addOption(skipConfirmation())
  .option(
    "--upgrade <id>",
    "preview and safely update the named installed plugin from one registry item"
  )
  .option("--replace", "explicitly replace an exclusive provider", false)
  .option(
    "--files-only",
    "export source and connection instructions to a temporary directory without installing or registering",
    false
  )
  .option(
    "-o, --overwrite",
    "authorize overwriting modified or untracked installed source",
    false
  )
  .addOption(dryRun())
  .addOption(projectDirectory())
  .action(
    async (
      input: readonly string[],
      raw: AddOperationOptions & Readonly<Record<string, unknown>>
    ): Promise<void> => {
      try {
        const cwd = path.resolve(raw.cwd);
        const flags = parseAddFlags(raw);
        validateAddOptions(raw, input, flags);
        let options: AddCommandOptions = { ...raw, ...flags };
        let items = input;
        if (
          !input.length &&
          !Object.keys(flags).length &&
          canPickItems(raw.yes)
        ) {
          const picked = await promptAddSelection(cwd, raw.filesOnly);
          if (!picked) {
            return;
          }
          ({ items } = picked);
          options = { ...options, ...picked.flags };
        }
        if (options.filesOnly) {
          await exportAddSelection(cwd, items, options);
          return;
        }
        await access(path.join(cwd, "agent.config.ts"));
        await assertUiCompatibility(cwd, [
          ...(await readInstalledPlugins(cwd)),
          ...(await readInstalledTools(cwd)),
        ]);
        const setup = await prepareAdd(cwd, items, options);
        if (!(await reviewAdd(cwd, setup, options))) {
          return;
        }
        const {
          plan,
          selectedGateway,
          selectedSandbox,
          selectedStorage,
          configEdit,
          keepStorageOptions,
        } = setup;
        logReplacementPlan(setup);
        logInstallationActivation(plan.items);
        if (options.dryRun) {
          return;
        }
        if (!options.yes) {
          const answer = await confirm({
            message: `Install ${plan.sources.join(", ")}?`,
          });
          if (isCancel(answer) || !answer) {
            return;
          }
        }
        await using _lock = await lockInstallation(cwd);
        await setup.verifyOwnership?.();
        const companion = await prepareDesktopCompanion(cwd, plan.plugins);
        await installPlan(
          cwd,
          plan,
          {
            finalize: async (): Promise<void> => {
              if (options.upgrade !== undefined) {
                checkInstalledUpgrade(cwd);
                return;
              }
              const manager = inferPackageManager(cwd);
              await runCommand(manager, ["install"], cwd);
              const formatter = {
                bun: ["run"],
                npm: ["exec", "--"],
                pnpm: ["exec"],
                yarn: ["run"],
              }[manager];
              await runCommand(
                manager,
                [
                  ...formatter,
                  "oxfmt",
                  "--write",
                  "package.json",
                  "chatjs/installed-dependencies.json",
                  ...(selectedSandbox ? ["agent/sandbox.ts"] : []),
                ],
                cwd
              );
            },
            managedTargets: [
              ...companion.targets,
              ...(selectedGateway
                ? ["chatjs/providers/gateway-defaults.ts"]
                : []),
              ...(selectedStorage && !keepStorageOptions
                ? ["chatjs/providers/storage-options.ts"]
                : []),
            ],
            overwrite: options.overwrite,
            reviewedReceipt: setup.reviewedReceipt,
            rollbackTargets: [
              ...companion.rollbackTargets,
              ...(hasNonEmptyValue(configEdit) ? ["agent.config.ts"] : []),
              ...(selectedGateway || selectedStorage || selectedSandbox
                ? [".env.example"]
                : []),
            ],
          },
          async (): Promise<void> => {
            await companion.install();
            if (selectedSandbox) {
              await configureSandboxProvider(cwd, selectedSandbox);
            }
            if (selectedGateway) {
              await configureGatewayProvider(cwd, selectedGateway);
            }
            if (selectedStorage && !keepStorageOptions) {
              await configureStorageProvider(cwd, selectedStorage);
            }
            if (hasNonEmptyValue(configEdit)) {
              await writeFile(path.join(cwd, "agent.config.ts"), configEdit);
            }
            await syncTools(cwd, { expected: plan.expected });
            await syncPlugins(cwd, {
              expected: plan.plugins.map((plugin) => plugin.id),
            });
          }
        );
        companion.print();
        warnMissingPluginMounts(cwd, plan.plugins);
        printSetupRequirements(setup);
        log.success(
          "Installed and registered. Review .env.local, then run setup."
        );
      } catch (error) {
        reportAddError(error, raw.filesOnly);
      }
    }
  );
