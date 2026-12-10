#!/usr/bin/env bun
import {
  chatProductPaths,
  isChatProductPath,
} from "../packages/cli/src/helpers/product-template";
import {
  boardTemplateFiles,
  writeBoardTemplate,
} from "../apps/board/template-source";
import { existsSync } from "node:fs";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  normalizeScaffoldContent,
  shouldCopyChatAppFile,
  shouldCopyElectronFile,
} from "../packages/cli/src/helpers/scaffold-content";
import { collectSnapshot } from "./sync-template-snapshot";
import { copyDevelopmentSupervisor } from "../packages/cli/src/helpers/copy-development-supervisor";
import { parseJsonObject } from "../packages/cli/src/helpers/json-object";
import { parsePackageJson } from "../packages/cli/src/helpers/package-manifest";
import path from "node:path";
import { resolvePackageDirectory } from "../packages/cli/src/helpers/resolve-package-directory";
import { tmpdir } from "node:os";
import { vendorPatchedPackage } from "../packages/cli/src/helpers/vendor-patched-package";

const join = (...segments: readonly string[]): string => path.join(...segments);
const relative = (from: string, to: string): string => path.relative(from, to);
const resolve = (...segments: readonly string[]): string =>
  path.resolve(...segments);
const MANIFEST_INDENT_SPACES = 2;
const EMPTY_IMPORT_LIST_LENGTH = 0;
const FAILURE_EXIT_STATUS = 1;
const rootDir = resolve(import.meta.dir, "..");
const isCheck = process.argv.includes("--check");
const rootPackageJsonPath = join(rootDir, "package.json");

// --- chat-app ---
const sourceDir = join(rootDir, "apps", "chat");
const templateDir = join(rootDir, "packages", "cli", "templates", "host");
const chatProductDir = join(
  rootDir,
  "packages",
  "cli",
  "templates",
  "chat-app"
);

const boardTemplateDir = join(
  rootDir,
  "packages",
  "cli",
  "templates",
  "board-app"
);

// --- electron ---
const electronSourceDir = join(rootDir, "apps", "electron");
const electronTemplateDir = join(
  rootDir,
  "packages",
  "cli",
  "templates",
  "electron"
);

// ─── chat-app filter ────────────────────────────────────────────────────────

const shouldCopyFilePath = (filePath: string): boolean =>
  shouldCopyChatAppFile(relative(sourceDir, filePath));

/** Files removed from the template after copying (relative to destination). */
const TEMPLATE_REMOVED_FILES = [
  "components/github-link.tsx",
  "components/docs-link.tsx",
  // This reference-app test requires both built-in tools, which scaffolds may omit.
  "components/part/tool-part.test.tsx",
  // This test covers the reference app's Vercel adapter; scaffolds select their own.
  "chatjs/providers/storage.test.ts",
];

/** Import lines stripped from template files after copying. */
const TEMPLATE_STRIPPED_IMPORTS = [
  'import { DocsLink } from "@/components/docs-link";',
  'import { GitHubLink } from "@/components/github-link";',
];

const removeTemplateReferences = async (destination: string): Promise<void> => {
  // Delete excluded files
  await Promise.all(
    TEMPLATE_REMOVED_FILES.map(async (file): Promise<void> => {
      await rm(join(destination, file), { force: true });
    })
  );

  // Strip imports that reference removed files
  if (TEMPLATE_STRIPPED_IMPORTS.length > EMPTY_IMPORT_LIST_LENGTH) {
    const headerPath = join(destination, "components", "header-actions.tsx");
    let content = await readFile(headerPath, "utf-8");
    for (const imp of TEMPLATE_STRIPPED_IMPORTS) {
      content = content.replace(`${imp}\n`, "");
    }
    // Remove JSX usage of the stripped components
    content = content.replaceAll(/\s*<DocsLink \/>/gu, "");
    content = content.replaceAll(/\s*<GitHubLink \/>/gu, "");
    await writeFile(headerPath, content);
  }
};

const rewriteTemplateStyles = async (destination: string): Promise<void> => {
  // Replace monorepo-aware @source paths with single-app path in chatjs.css
  const globalsCssPath = join(destination, "app", "chatjs.css");
  let globalsCss = await readFile(globalsCssPath, "utf-8");
  globalsCss = globalsCss.replace(
    /@source "\.\.\/node_modules\/streamdown\/dist\/\*\.js";\n@source "\.\.\/\.\.\/\.\.\/node_modules\/streamdown\/dist\/\*\.js";/u,
    '@source "../node_modules/streamdown/dist/*.js";'
  );
  await writeFile(globalsCssPath, globalsCss);
};

const stampTemplateManifest = async (destination: string): Promise<void> => {
  const rootPackageJson = parsePackageJson(
    await readFile(rootPackageJsonPath, "utf-8")
  );
  const packageJsonPath = join(destination, "package.json");
  const packageJson = parseJsonObject(
    await readFile(packageJsonPath, "utf-8"),
    "Template package.json"
  );
  packageJson.packageManager = rootPackageJson.packageManager;
  await writeFile(
    packageJsonPath,
    `${JSON.stringify(packageJson, null, MANIFEST_INDENT_SPACES)}\n`
  );
};

const applyTemplateTransforms = async (destination: string): Promise<void> => {
  await copyDevelopmentSupervisor(rootDir, destination);
  await normalizeScaffoldContent(destination);
  await removeTemplateReferences(destination);
  await rewriteTemplateStyles(destination);
  await vendorPatchedPackage({
    destination,
    packageDir: await resolvePackageDirectory(
      "@workflow/world-postgres",
      sourceDir
    ),
    packageName: "@workflow/world-postgres",
    patchPath: join(rootDir, "patches", "workflow-world-postgres@5.1.1.patch"),
  });

  await stampTemplateManifest(destination);
};

const applyElectronTemplateTransforms = async (
  destination: string
): Promise<void> => {
  const brandingScript = join(destination, "scripts/write-branding.ts");
  const source = await readFile(brandingScript, "utf-8");
  await writeFile(
    brandingScript,
    source
      .replace('"../../chat/lib/config"', '"../../lib/config"')
      .replace(
        '"../../chat/chatjs/plugins/desktop/protocol"',
        '"../../chatjs/plugins/desktop/protocol"'
      )
  );

  // The package.json transform replaces the hardcoded package name and repository.
  const packageJsonPath = join(destination, "package.json");
  let packageJson = await readFile(packageJsonPath, "utf-8");
  packageJson = packageJson.replace(
    /"name": "@chat-js\/electron"/u,
    '"name": "__PROJECT_NAME__-electron"'
  );
  packageJson = packageJson.replace(
    /"url": "https:\/\/github.com\/FranciscoMoretti\/chat-js.git"/u,
    '"url": "https://github.com/__GITHUB_OWNER__/__GITHUB_REPO__.git"'
  );
  await writeFile(packageJsonPath, packageJson);
};
const copyElectronTemplate = async (destination: string): Promise<void> => {
  await rm(destination, { force: true, recursive: true });
  await cp(electronSourceDir, destination, {
    filter: (file): boolean =>
      shouldCopyElectronFile(relative(electronSourceDir, file)),
    recursive: true,
  });
  await applyElectronTemplateTransforms(destination);
};
const copyTemplate = async (destination: string): Promise<void> => {
  await rm(destination, { force: true, recursive: true });
  await cp(sourceDir, destination, {
    filter: (file) =>
      shouldCopyFilePath(file) &&
      !isChatProductPath(relative(sourceDir, file)) &&
      relative(sourceDir, file) !== "template-appearance.ts",
    recursive: true,
  });
  await applyTemplateTransforms(destination);
  const overlaps = boardTemplateFiles.filter((file) =>
    existsSync(join(destination, file))
  );
  if (overlaps.length > 0) {
    throw new Error(`Shared host and Board both own: ${overlaps.join(", ")}`);
  }
};
const copyChatProduct = async (destination: string): Promise<void> => {
  await rm(destination, { force: true, recursive: true });
  await mkdir(destination, { recursive: true });
  await Promise.all(
    chatProductPaths.map(async (file) => {
      const source = join(sourceDir, file);
      await cp(source, join(destination, file), {
        recursive: true,
        filter: shouldCopyFilePath,
      });
    })
  );
};
const copyBoardTemplate = async (destination: string): Promise<void> => {
  await rm(destination, { force: true, recursive: true });
  await writeBoardTemplate(destination);
};
const reportSnapshotParity = (
  label: string,
  expectedSnapshot: Readonly<Pick<Map<string, string>, "entries">>,
  actualSnapshot: Readonly<Pick<Map<string, string>, "entries">>
): boolean => {
  const expectedEntries = [...expectedSnapshot.entries()].toSorted(
    (
      [leftPath]: readonly [string, string],
      [rightPath]: readonly [string, string]
    ): number => leftPath.localeCompare(rightPath)
  );
  const actualEntries = [...actualSnapshot.entries()].toSorted(
    (
      [leftPath]: readonly [string, string],
      [rightPath]: readonly [string, string]
    ): number => leftPath.localeCompare(rightPath)
  );

  if (JSON.stringify(expectedEntries) !== JSON.stringify(actualEntries)) {
    console.error(
      `${label}: template drift detected. Run \`bun template:sync\`.`
    );
    return false;
  }
  console.log(`${label}: template is synced.`);
  return true;
};

const assertSynced = async (
  label: string,
  actualDir: string,
  copyFn: (dest: string) => Promise<void>
): Promise<boolean> => {
  const templateStats = await stat(actualDir).catch(() => null);
  if (!templateStats || !templateStats.isDirectory()) {
    console.error(
      `${label}: template folder missing. Run \`bun template:sync\`.`
    );
    return false;
  }

  const tempParent = await mkdtemp(join(tmpdir(), "chat-template-"));
  const tempDir = join(tempParent, label);
  await copyFn(tempDir);

  const [expectedSnapshot, actualSnapshot] = await Promise.all([
    collectSnapshot(tempDir),
    collectSnapshot(actualDir),
  ]);

  await rm(tempParent, { force: true, recursive: true });

  return reportSnapshotParity(label, expectedSnapshot, actualSnapshot);
};

const agentTemplateDir = join(rootDir, "packages", "cli", "templates", "agent");

const copyAgentTemplate = async (destination: string) => {
  await rm(destination, { force: true, recursive: true });
  await Promise.all(
    ["scaffold", "channels"].map(async (directory) => {
      // These two trees are authored as ordinary EVE source in the agent workspace.
      await cp(
        join(rootDir, "packages", "agent", directory),
        join(destination, directory),
        { recursive: true }
      );
    })
  );
};

if (isCheck) {
  const results = await Promise.all([
    assertSynced("agent", agentTemplateDir, copyAgentTemplate),
    assertSynced("host", templateDir, copyTemplate),
    assertSynced("chat-app", chatProductDir, copyChatProduct),
    assertSynced("board-app", boardTemplateDir, copyBoardTemplate),
    assertSynced("electron", electronTemplateDir, copyElectronTemplate),
  ]);
  if (results.some((ok): boolean => !ok)) {
    process.exit(FAILURE_EXIT_STATUS);
  }
} else {
  await copyAgentTemplate(agentTemplateDir);
  await copyTemplate(templateDir);
  console.log("Synced templates/host from the shared Next host.");
  await copyChatProduct(chatProductDir);
  console.log("Synced templates/chat-app from apps/chat.");
  await copyBoardTemplate(boardTemplateDir);
  console.log("Synced templates/board-app from apps/board.");
  await copyElectronTemplate(electronTemplateDir);
  console.log("Synced templates/electron from apps/electron.");
}
