import { isTestSource } from "../../../registry/test-source";
import { renderModelPolicy } from "./config-builder";
import { applications } from "../../../registry/applications";
import type { WebApplicationId } from "../../../registry/applications";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { toolItems } from "../../../registry/src/tools/catalog";
import { isJsonObject } from "./json-object";

// Runtime regressions, historical migration tools and sample evaluations stay
// in the reference repository rather than becoming downstream app source.
const REPOSITORY_ONLY_FILES = new Set([
  "agent/channels/slack.ts",
  "agent/connections/notion.ts",
  "docs/single-agent-verification.md",
  "docs/cleanup.md",
  "scripts/check-worker-typescript.ts",
  "scripts/worker-bundle-source.ts",
  "scripts/worktree-setup.sh",
  "components/test-dom-harness.ts",
  "hooks/use-media-query.tsx",
  "CHANGELOG.md",
  "components/header-actions.tsx",
  "components/github-link.tsx",
  "components/docs-link.tsx",

  ...toolItems.flatMap((item) =>
    item.files.flatMap(({ target }) =>
      target?.startsWith("~/agent/") ? [target.slice(2)] : []
    )
  ),
  "scripts/db-branch-create.sh",
  "scripts/db-branch-delete.sh",
  "scripts/db-branch-use.sh",
  "scripts/with-db.sh",
  // Only the visual fixture imports these. Native setup installs each copied primitive.
  "components/ui/button-group.tsx",
  "components/ui/progress.tsx",
  "components/ui/toggle.tsx",
  "evalite.config.ts",
  "lib/ai/eval-agent.ts",
  "scripts/repair-search-preview.sql",
]);

const isRepositoryOnlyFile = (relativePath: string): boolean => {
  const file = relativePath.split(path.sep).join("/");
  return (
    REPOSITORY_ONLY_FILES.has(file) ||
    file === "evals" ||
    file.startsWith("evals/")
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

// Editor instructions belong to the repository. EVE skills are runtime
// capabilities, installed separately when selected.
export const isMaintainerSource = (name: string) =>
  name === "AGENTS.md" || name === ".agents" || isTestSource(name);

const shouldCopyAppFile = (relativePath: string): boolean => {
  const segments = relativePath.split(path.sep);
  return !segments.some(
    (segment): boolean =>
      isMaintainerSource(segment) ||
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
  !isRepositoryOnlyFile(relativePath);

const webDevelopmentFiles = [
  "README.md",
  "next-env.d.ts",
  "app.config.ts",
  "agent/options.ts",
  "chatjs",
  "lib/db/migrations",
  "hosting",
];
export const shouldCopyProductFile = (
  app: WebApplicationId,
  relativePath: string,
  host: ReadonlyMap<string, string>
): boolean => {
  const file = relativePath.split(path.sep).join("/");
  if (file === ".env.example" || file === "application.mts" || host.has(file)) {
    return false;
  }
  if (app === "chat") {
    return shouldCopyChatAppFile(relativePath);
  }
  return (
    shouldCopyAppFile(relativePath) &&
    !file.split("/").some((part) => part.startsWith(".")) &&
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

const normalizePackageManifest = async (
  packagePath: string,
  product: WebApplicationId
): Promise<void> => {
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
    "@playwright/test",
    "@types/pg",
    "@types/react-test-renderer",
    "react-test-renderer",
    "vite-tsconfig-paths",
    "vitest",
    // Board repository integrations use Just Bash for local sessions.
    ...(product === "chat" ? ["just-bash"] : []),
    "pg",
    "evalite",
    "better-sqlite3",
  ]) {
    Reflect.deleteProperty(manifest.devDependencies ?? {}, dependency);
  }
  for (const script of Object.keys(manifest.scripts ?? {})) {
    if (script !== "test:types" && /^(?:eval:|test(?:$|:))/u.test(script)) {
      Reflect.deleteProperty(manifest.scripts ?? {}, script);
    }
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
const normalizeScaffoldContent = async (
  destination: string,
  product: WebApplicationId
): Promise<void> => {
  await normalizePackageManifest(
    path.join(destination, "package.json"),
    product
  );
  await normalizeTsConfig(path.join(destination, "tsconfig.json"));
  if (applications[product].modelPicker) {
    await mkdir(path.join(destination, "lib"), { recursive: true });
    await writeFile(
      path.join(destination, "lib/model-policy.ts"),
      renderModelPolicy()
    );
  }
};
export {
  normalizeScaffoldContent,
  shouldCopyChatAppFile,
  shouldCopyElectronFile,
};
