import chatTests from "./chat-starter-tests.json";
import type { WebApplicationId } from "../../../registry/applications";
import { applications } from "../../../registry/applications";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  researchAgentDirectories,
  researchAgentFiles,
} from "../../../registry/src/tools/research";
import { isJsonObject } from "./json-object";

// Unit tests ship only when the app explicitly includes them. Feature tests
// stay in the repository even when a new plugin directory is added.
const starterTests = new Set(chatTests);
const unitTest = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;

// Runtime regressions, historical migration tools and sample evaluations stay
// in the reference repository rather than becoming downstream app source.
const REPOSITORY_ONLY_FILES = new Set([
  "agent/channels/slack.ts",
  "agent/connections/notion.ts",
  "docs/single-agent-verification.md",
  "docs/cleanup.md",
  "scripts/worktree-setup.sh",
  "components/test-dom-harness.ts",
  "hooks/use-media-query.tsx",
  "tests/fixtures/eve-subagent-tool.ts",
  "tests/visual-capture.css",
  "CHANGELOG.md",

  ...researchAgentFiles,
  "tests/native-research-runtime.ts",
  "scripts/db-branch-create.sh",
  "scripts/db-branch-delete.sh",
  "scripts/db-branch-use.sh",
  "scripts/with-db.sh",
  "components/model-toolbar-visual-fixture.tsx",
  "components/ui/layout-primitives-visual-fixture.tsx",
  "components/ui/ui-primitives-visual-fixture.tsx",
  // Only the visual fixture imports these. Native setup installs each copied primitive.
  "components/ui/button-group.tsx",
  "components/ui/progress.tsx",
  "components/ui/toggle.tsx",
  "evalite.config.ts",
  "playwright.visual.config.ts",
  "playwright.guest.config.ts",
  "lib/ai/eval-agent.ts",
  "scripts/repair-search-preview.sql",
  "tests/fixtures/eve-oauth-mcp-server.ts",
  "vitest.eve.config.ts",
  "vitest.eve-provider.config.ts",
]);

const isRepositoryOnlyFile = (relativePath: string): boolean => {
  const file = relativePath.split(path.sep).join("/");
  return (
    REPOSITORY_ONLY_FILES.has(file) ||
    (unitTest.test(file) && !starterTests.has(file)) ||
    researchAgentDirectories.some(
      (directory): boolean =>
        file === directory || file.startsWith(`${directory}/`)
    ) ||
    file === "evals" ||
    file.startsWith("evals/") ||
    file.startsWith("tests/eve-") ||
    file === "tests/visual" ||
    file.startsWith("tests/visual/") ||
    file === "app/(chat)/visual-fixtures" ||
    file.startsWith("app/(chat)/visual-fixtures/") ||
    (file.startsWith("tests/") &&
      (file.endsWith(".visual.e2e.ts") ||
        file
          .split("/")
          .some((segment): boolean =>
            segment.endsWith(".visual.e2e.ts-snapshots")
          ))) ||
    (file.startsWith("playwright.eve") && file.endsWith(".config.ts"))
  );
};

const EXCLUDED_SEGMENTS = new Set([
  ".devtools",
  ".eve",
  ".output",
  ".vercel",
  "eve-results",
  "node_modules",
  ".next",
  ".turbo",
  "playwright",
  "playwright-report",
  "test-results",
  "uiverify-archive",
  "blob-report",
  "dist",
  "build",
]);
const EXCLUDED_FILES = new Set([".DS_Store", "bun.lock", "bun.lockb"]);

const shouldCopyAppFile = (relativePath: string): boolean => {
  const segments = relativePath.split(path.sep);
  return !segments.some(
    (segment): boolean =>
      EXCLUDED_SEGMENTS.has(segment) ||
      EXCLUDED_FILES.has(segment) ||
      segment.endsWith(".tsbuildinfo") ||
      (segment.startsWith(".env") && segment !== ".env.example")
  );
};

const shouldCopyChatAppFile = (relativePath: string): boolean =>
  shouldCopyAppFile(relativePath) &&
  !(
    relativePath.startsWith(`chatjs${path.sep}`) &&
    !["core", "providers", "plugins", "tools", "generated"].some(
      (directory) =>
        relativePath === `chatjs${path.sep}${directory}` ||
        relativePath.startsWith(`chatjs${path.sep}${directory}${path.sep}`)
    )
  ) &&
  !relativePath.endsWith("-visual-fixture.tsx") &&
  !relativePath.endsWith(".visual.css") &&
  !isRepositoryOnlyFile(relativePath);

const webDevelopmentFiles = [
  "AGENTS.md",
  "README.md",
  "next-env.d.ts",
  "app.config.ts",
  "agent.config.ts",
  "tests",
  "chatjs",
  "lib/db/migrations",
  `${applications.board.workerRoot}/hosting`,
];
export const shouldCopyProductFile = (
  app: WebApplicationId,
  relativePath: string,
  host: ReadonlyMap<string, string>
): boolean => {
  const file = relativePath.split(path.sep).join("/");
  if (file === "application.mts" || host.has(file)) {
    return false;
  }
  if (app === "chat") {
    return shouldCopyChatAppFile(relativePath);
  }
  if (app === "board" && file === `${applications.board.workerRoot}/bun.lock`) {
    return true;
  }
  return (
    shouldCopyAppFile(relativePath) &&
    !file.split("/").some((part) => part.startsWith(".")) &&
    !unitTest.test(file) &&
    !webDevelopmentFiles.some(
      (name) => file === name || file.startsWith(`${name}/`)
    )
  );
};

const shouldCopyElectronFile = (relativePath: string): boolean =>
  shouldCopyAppFile(relativePath) &&
  !relativePath
    .split(path.sep)
    .some(
      (segment) =>
        segment === "release" ||
        segment === "out" ||
        segment === "branding.json"
    );

// Remove the reference-app project while retaining the starter behavior suites.
const REFERENCE_VISUAL_PROJECT =
  /^ {4}\{\n {6}name: "visual",[\s\S]*?^ {4}\},\n/gmu;

interface ScaffoldPackageManifest {
  imports?: Record<string, unknown> | null;
  dependencies?: Record<string, unknown> | null;
  devDependencies?: Record<string, unknown> | null;
  overrides?: Record<string, unknown> | null;
  scripts?: Record<string, unknown> | null;
}

interface ScaffoldTsConfig {
  compilerOptions: { paths: Record<string, unknown> };
}

const isScaffoldPackageManifest = (
  value: unknown
): value is ScaffoldPackageManifest =>
  isJsonObject(value) &&
  ["dependencies", "devDependencies", "imports", "overrides", "scripts"].every(
    (key) =>
      !Object.hasOwn(value, key) ||
      value[key] === null ||
      isJsonObject(value[key])
  );

const parseScaffoldPackageManifest = (
  source: string
): ScaffoldPackageManifest => {
  const value: unknown = JSON.parse(source);
  if (!isScaffoldPackageManifest(value)) {
    throw new TypeError(
      "Template package.json must be an object with object-valued dependency, override, and script maps."
    );
  }
  // Return the original JSON data object: unknown extension fields and key order
  // survive normalization, and optional null maps keep their existing sentinel.
  return value;
};

const isScaffoldTsConfig = (value: unknown): value is ScaffoldTsConfig =>
  isJsonObject(value) &&
  isJsonObject(value.compilerOptions) &&
  isJsonObject(value.compilerOptions.paths);

const parseScaffoldTsConfig = (source: string): ScaffoldTsConfig => {
  const value: unknown = JSON.parse(source);
  if (!isScaffoldTsConfig(value)) {
    throw new TypeError(
      "Template tsconfig.json must declare an object-valued compilerOptions.paths map."
    );
  }
  return value;
};

const JSON_INDENTATION_SPACES = 2;

const formattedScaffoldJson = (value: unknown): string =>
  `${JSON.stringify(value, null, JSON_INDENTATION_SPACES)}\n`;

const isRepositoryOnlyDependency = (name: string): boolean =>
  name.startsWith("@lexical/") ||
  name.startsWith("@codemirror/") ||
  [
    "codemirror",
    "diff",
    "lexical",
    "papaparse",
    "react-data-grid",
    "read-excel-file",
  ].includes(name);

const normalizePackageManifest = async (packagePath: string): Promise<void> => {
  const manifest = parseScaffoldPackageManifest(
    await readFile(packagePath, "utf-8")
  );
  const dependencies = manifest.dependencies ?? {};
  for (const name of Object.keys(dependencies).filter((dependencyName) =>
    isRepositoryOnlyDependency(dependencyName)
  )) {
    Reflect.deleteProperty(dependencies, name);
  }
  // Generated apps use the fallback until their owner enables the query inspector.
  const queryDevtools = manifest.imports?.["#query-devtools"];
  if (isJsonObject(queryDevtools)) {
    delete queryDevtools.development;
  }
  for (const dependency of [
    "@tanstack/react-query-devtools",
    "@types/papaparse",
    "@electric-sql/pglite",
    "pg",
    "@types/pg",
    "evalite",
    "better-sqlite3",
  ]) {
    Reflect.deleteProperty(manifest.devDependencies ?? {}, dependency);
  }
  for (const script of [
    "eval:dev",
    "eval:serve",
    "test:native",
    "test:research:native",
    "test:eve:live",
    "test:tools:live",
  ]) {
    Reflect.deleteProperty(manifest.scripts ?? {}, script);
  }
  Reflect.deleteProperty(manifest.overrides ?? {}, "evalite");
  await writeFile(packagePath, formattedScaffoldJson(manifest));
};
const normalizeTsConfig = async (tsconfigPath: string): Promise<void> => {
  const tsconfig = parseScaffoldTsConfig(await readFile(tsconfigPath, "utf-8"));
  delete tsconfig.compilerOptions.paths["@eve-test/*"];
  delete tsconfig.compilerOptions.paths["@world-postgres-test/*"];
  await writeFile(tsconfigPath, formattedScaffoldJson(tsconfig));
};
const removeReferenceVisualProject = async (
  destination: string
): Promise<void> => {
  const playwrightPath = path.join(destination, "playwright.config.ts");
  const playwright = await readFile(playwrightPath, "utf-8");
  await writeFile(
    playwrightPath,
    playwright.replace(REFERENCE_VISUAL_PROJECT, "")
  );
};
const normalizeStandaloneLintConfig = async (
  destination: string
): Promise<void> => {
  const lintPath = path.join(destination, "oxlint.config.ts");
  const lint = await readFile(lintPath, "utf-8");
  // The copied app config becomes the project root, where Oxlint permits typeAware.
  let standaloneLint = lint;
  if (!lint.includes("options: { typeAware: true }")) {
    standaloneLint = lint.replace(
      "  overrides: [",
      "  options: { typeAware: true },\n  overrides: ["
    );
  }
  await writeFile(lintPath, standaloneLint);
};
const normalizeScaffoldContent = async (destination: string): Promise<void> => {
  await normalizePackageManifest(path.join(destination, "package.json"));
  await normalizeTsConfig(path.join(destination, "tsconfig.json"));
  if (existsSync(path.join(destination, "playwright.config.ts"))) {
    await removeReferenceVisualProject(destination);
  }
  await normalizeStandaloneLintConfig(destination);
};
export {
  normalizeScaffoldContent,
  shouldCopyChatAppFile,
  shouldCopyElectronFile,
};
