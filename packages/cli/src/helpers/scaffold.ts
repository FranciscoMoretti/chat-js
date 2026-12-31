import type {
  ApplicationId,
  WebApplicationId,
} from "../../../registry/applications";
import { applications } from "../../../registry/applications";
import { selectCoreDependencies } from "../../../registry/core-dependencies";
import { registry } from "../../../registry/registry";
import { itemClaims } from "../../../registry/src/installation-ownership";
import { targetPath } from "../../../registry/src/file-ownership";
import { requireTemplateDir } from "./template-directory";
import {
  copyFile,
  cp,
  mkdir,
  readFile,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import {
  isJsonObject,
  isStringArray,
  parseJsonObject,
  requireJsonObject,
} from "./json-object";
import {
  normalizeScaffoldedPackageJson,
  parsePackageJson,
} from "./package-manifest";
import type { PackageManager } from "#cli/types";
import { existsSync } from "node:fs";
import { initializePluginUi } from "#cli/utils/sync-plugins";
import pathModule from "node:path";
import { optionalFile } from "#cli/utils/installation-files";
import { registryUrl } from "#cli/registry/shadcn";
import { shouldCopyElectronFile } from "./scaffold-content";
import { runCommand } from "#cli/utils/run-command";
import { toolRegistrationTargets, syncTools } from "#cli/utils/sync-tools";

const JSON_INDENTATION_SPACES = 2;

const PNPM_BUILD_SCRIPT_ALLOWLIST = [
  "@mongodb-js/zstd",
  "cbor-extract",
  "electron",
  "electron-winstaller",
  "esbuild",
  "fs-xattr",
  "macos-alias",
  "node-liblzma",
  "sharp",
] as const;

const runScript = (packageManager: PackageManager, script: string): string =>
  `${packageManager} run ${script}`;

const replaceInFile = async (
  filePath: string,
  replacements: readonly (readonly [string, string])[]
): Promise<void> => {
  const source = await optionalFile(filePath);
  if (source === null) {
    return;
  }
  let content = source.toString("utf-8");
  for (const [search, replacement] of replacements) {
    content = content.replaceAll(search, replacement);
  }
  await writeFile(filePath, content);
};

const resetInstallableTools = async (destination: string): Promise<void> => {
  const toolsDir = pathModule.join(destination, "chatjs", "tools");
  await rm(toolsDir, { force: true, recursive: true });
  await mkdir(toolsDir, { recursive: true });
  await Promise.all(
    toolRegistrationTargets.map(async (file) => {
      await rm(pathModule.join(destination, file), { force: true });
    })
  );
  await syncTools(destination);
};
const writePnpmWorkspaceConfig = async (
  destination: string,
  options: {
    readonly blockExoticSubdeps?: boolean;
    readonly overrides?: Readonly<Record<string, string>>;
  } = {}
): Promise<void> => {
  const packageLines = ["packages:", "  - ."];
  const buildPackages = PNPM_BUILD_SCRIPT_ALLOWLIST.map((name) =>
    name.startsWith("@") ? JSON.stringify(name) : name
  );
  const pnpm10Lines = [
    "onlyBuiltDependencies:",
    ...buildPackages.map((name) => `  - ${name}`),
  ];
  const pnpm11Lines = [
    "allowBuilds:",
    ...buildPackages.map((name) => `  ${name}: true`),
  ];
  let supplyChainLines: string[] = [];
  if (typeof options.blockExoticSubdeps === "boolean") {
    supplyChainLines = [`blockExoticSubdeps: ${options.blockExoticSubdeps}`];
  }

  await writeFile(
    pathModule.join(destination, "pnpm-workspace.yaml"),
    `${[
      ...packageLines,
      ...(options.overrides
        ? [`overrides: ${JSON.stringify(options.overrides)}`]
        : []),
      "minimumReleaseAge: 0",
      ...pnpm10Lines,
      ...pnpm11Lines,
      ...supplyChainLines,
    ].join("\n")}\n`
  );
};
const normalizeWebAppFiles = async (
  destination: string,
  packageManager: PackageManager,
  app: WebApplicationId
): Promise<void> => {
  await replaceInFile(pathModule.join(destination, "scripts", "check-env.ts"), [
    [
      " * Run via `bun run check-env` or automatically in prebuild.",
      ` * Run via \`${runScript(packageManager, "check-env")}\` or automatically in prebuild.`,
    ],
  ]);

  const vercelJsonPath = pathModule.join(destination, "vercel.json");
  const vercelFile = await optionalFile(vercelJsonPath);
  if (vercelFile) {
    const vercelJson = parseJsonObject(
      vercelFile.toString("utf-8"),
      "Template vercel.json"
    );
    // Deployment branch rules belong to the reference app.
    delete vercelJson.git;
    if (app === "chat") {
      vercelJson.installCommand = `${packageManager} install`;
    }
    vercelJson.buildCommand = runScript(packageManager, "build");
    await writeFile(
      vercelJsonPath,
      `${JSON.stringify(vercelJson, null, JSON_INDENTATION_SPACES)}\n`
    );
  }

  await resetInstallableTools(destination);
};

const normalizeElectronFiles = async (
  destination: string,
  packageManager: PackageManager
): Promise<void> => {
  await replaceInFile(pathModule.join(destination, "tsconfig.json"), [
    ['"../chat/*"', '"../*"'],
  ]);
  const scriptPlaceholder = `\${script}`;

  await replaceInFile(pathModule.join(destination, "forge.config.ts"), [
    [
      "Run \\`bun run prebuild\\`",
      `Run \\\`${runScript(packageManager, "prebuild")}\\\``,
    ],
    ["runBunScript", "runPackageManagerScript"],
    [
      'spawnSync("bun", ["run", script], {',
      `spawnSync("${packageManager}", ["run", script], {`,
    ],
    [
      'spawn("bun", ["run", script], {',
      `spawn("${packageManager}", ["run", script], {`,
    ],
    [
      `bun run ${scriptPlaceholder} failed`,
      `${packageManager} run ${scriptPlaceholder} failed`,
    ],
  ]);

  if (packageManager === "pnpm") {
    await writePnpmWorkspaceConfig(destination, { blockExoticSubdeps: false });
  }
};
const excludeElectronFromRootTypecheck = async (
  projectDir: string
): Promise<void> => {
  const tsconfigPath = pathModule.join(projectDir, "tsconfig.json");
  const tsconfig = parseJsonObject(
    await readFile(tsconfigPath, "utf-8"),
    "Project tsconfig.json"
  );
  const exclusions = tsconfig.exclude ?? [];
  if (!isStringArray(exclusions)) {
    throw new TypeError(
      "Project tsconfig.json exclude must be an array of strings."
    );
  }
  tsconfig.exclude = [...new Set([...exclusions, "electron"])];
  await writeFile(
    tsconfigPath,
    `${JSON.stringify(tsconfig, null, JSON_INDENTATION_SPACES)}\n`
  );
};

// Only the Chat template includes the reference plugin installation. A registry
// target in another starter can be app-owned (e.g. Board’s native channel).
const referenceFiles = (app: WebApplicationId) =>
  app === "chat"
    ? [
        ...new Set(
          registry.items
            .flatMap(itemClaims)
            .map((claim) => targetPath(claim.target))
        ),
      ]
    : [];

const scaffoldFromTemplate = async (
  destination: string,
  options: {
    readonly packageManager?: PackageManager;
    readonly app?: WebApplicationId;
  } = {}
): Promise<void> => {
  const packageManager = options.packageManager ?? "bun";
  const app = options.app ?? "chat";
  const host = requireTemplateDir("host");
  const product = requireTemplateDir(applications[app].template);
  await cp(host, destination, { recursive: true });
  await cp(product, destination, {
    recursive: true,
    filter: (file) =>
      pathModule.relative(product, file) !==
      pathModule.join("lib", "db", "migrations"),
  });

  const registryTargets = referenceFiles(app);
  await Promise.all(
    registryTargets.map(async (file) => {
      await rm(pathModule.join(destination, file), { force: true });
    })
  );

  // Packing with npm omits nested .gitignore files, so materialize the app's rules.
  await writeFile(
    pathModule.join(destination, ".gitignore"),
    "node_modules/\n.next/\n.env*\n!.env.example\n.vercel/\n.devtools/\n*.tsbuildinfo\nelectron/out/\nelectron/dist/\n"
  );
  const packageJsonPath = pathModule.join(destination, "package.json");
  const packageJson = normalizeScaffoldedPackageJson(
    parsePackageJson(await readFile(packageJsonPath, "utf-8")),
    {
      packageManager,
      template: applications[app].template,
    }
  );
  packageJson.dependencies = selectCoreDependencies(
    packageJson.dependencies ?? {},
    applications[app]
  );
  packageJson.devDependencies = selectCoreDependencies(
    packageJson.devDependencies ?? {},
    applications[app]
  );
  // Typography pins an older parser. pnpm and Yarn ignore npm overrides.
  const parser = packageJson.overrides?.["postcss-selector-parser"];
  const overrides =
    typeof parser === "string"
      ? { "postcss-selector-parser": parser }
      : undefined;
  if (packageManager === "pnpm") {
    await writePnpmWorkspaceConfig(destination, { overrides });
  }
  const manifest =
    packageManager === "yarn" && overrides
      ? {
          ...packageJson,
          resolutions: { ...packageJson.resolutions, ...overrides },
        }
      : packageJson;
  await writeFile(
    packageJsonPath,
    `${JSON.stringify(manifest, null, JSON_INDENTATION_SPACES)}\n`
  );
  const componentsPath = pathModule.join(destination, "components.json");
  const components = parseJsonObject(
    await readFile(componentsPath, "utf-8"),
    "Template components.json"
  );
  components.registries = {
    ...requireJsonObject(
      components.registries ?? {},
      "Template components.json registries"
    ),
    "@chatjs": process.env.CHATJS_REGISTRY_URL ?? registryUrl,
  };
  await writeFile(
    componentsPath,
    `${JSON.stringify(components, null, JSON_INDENTATION_SPACES)}\n`
  );
  const directories = new Set<string>();
  for (const file of registryTargets) {
    let directory = pathModule.dirname(file);
    while (directory !== ".") {
      directories.add(directory);
      directory = pathModule.dirname(directory);
    }
  }
  for (const directory of [...directories].toSorted(
    (leftDirectory, rightDirectory) =>
      rightDirectory.length - leftDirectory.length
  )) {
    try {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Remove children before their empty parents.
      await rmdir(pathModule.join(destination, directory));
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        ["ENOENT", "ENOTEMPTY", "EEXIST"].includes(String(error.code))
      )) {
        throw error;
      }
    }
  }
  await initializePluginUi(destination, app);
  await normalizeWebAppFiles(destination, packageManager, app);
};

interface ElectronScaffoldOptions {
  readonly app?: ApplicationId;
  readonly projectName: string;
  readonly packageManager?: PackageManager;
}

const scaffoldElectron = async (
  projectDir: string,
  opts: ElectronScaffoldOptions
): Promise<void> => {
  const packageManager = opts.packageManager ?? "bun";
  const rootPackageJsonPath = pathModule.join(projectDir, "package.json");
  const rootPackageJson = parseJsonObject(
    await readFile(rootPackageJsonPath, "utf-8"),
    "Project package.json"
  );
  const electronOptions: {
    packageManager: PackageManager;
    template: "electron";
    tsxVersion?: string;
  } = { packageManager, template: "electron" };
  if (
    isJsonObject(rootPackageJson.devDependencies) &&
    typeof rootPackageJson.devDependencies.tsx === "string"
  ) {
    electronOptions.tsxVersion = rootPackageJson.devDependencies.tsx;
  }
  const destination = pathModule.join(projectDir, "electron");
  if (existsSync(destination)) {
    throw new Error(
      "The electron directory already exists. Keep or move it before scaffolding a new companion."
    );
  }
  // Never merge with or clean up a directory created by someone else.
  await mkdir(destination);
  try {
    const template = requireTemplateDir("electron");
    await cp(template, destination, {
      filter: (file) => {
        const name = pathModule.relative(template, file);
        return (
          name !== "icon.png" &&
          name !== "board-icon.png" &&
          shouldCopyElectronFile(name)
        );
      },
      recursive: true,
    });
    await copyFile(
      pathModule.join(
        template,
        opts.app === "board" ? "board-icon.png" : "icon.png"
      ),
      pathModule.join(destination, "icon.png")
    );
    const packageJsonPath = pathModule.join(destination, "package.json");
    const packageJsonSource = await readFile(packageJsonPath, "utf-8");
    const packageJson = normalizeScaffoldedPackageJson(
      parsePackageJson(
        packageJsonSource
          .replace("__PROJECT_NAME__-electron", `${opts.projectName}-electron`)
          .replace("__GITHUB_OWNER__", "your-github-username")
          .replace("__GITHUB_REPO__", opts.projectName)
      ),
      electronOptions
    );
    await writeFile(
      packageJsonPath,
      `${JSON.stringify(packageJson, null, JSON_INDENTATION_SPACES)}\n`
    );
    await normalizeElectronFiles(destination, packageManager);
    await excludeElectronFromRootTypecheck(projectDir);
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
};

const scaffoldFromGit = async (
  url: string,
  destination: string
): Promise<void> => {
  await runCommand(
    "git",
    ["clone", "--depth", "1", url, destination],
    process.cwd()
  );
  await rm(pathModule.join(destination, ".git"), {
    force: true,
    recursive: true,
  });
};
export { scaffoldElectron, scaffoldFromGit, scaffoldFromTemplate };
