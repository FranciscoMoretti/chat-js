import {
  isStringArray,
  parseJsonObject,
  requireJsonObject,
} from "../src/helpers/json-object";
import { expect } from "bun:test";
import { format } from "oxfmt";
import {
  readProjectFiles,
  compareProjects,
} from "@chat-js/registry-validation";
import type { ProjectFiles } from "@chat-js/registry-validation";
import { renderValidationProject } from "../../registry/scripts/validation-project";
import { generateInstallation } from "../../registry/scripts/installation-generator";
import { runNativeShadcn } from "../src/helpers/initialize-shadcn";
import { existsSync, readdirSync } from "node:fs";
import { scaffoldNativeProject } from "../src/helpers/native-scaffold";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { InstallationSelection } from "../../registry/installation";
import { writeProjectHosting } from "../src/helpers/project-hosting";
import { writeAgentConfiguration } from "../src/helpers/agent-configuration";
import { parsePackageJson } from "../src/helpers/package-manifest";
import formatConfig from "../../../apps/chat/oxfmt.config";

const fixtures = new Map<string, Map<string, Uint8Array>>();
// Installation bookkeeping, package-manager products and timestamped migration history
// are independently exercised by their existing integration checks.
const comparable = (file: string): boolean =>
  file !== "next-env.d.ts" &&
  !(
    file.startsWith("chatjs/") &&
    file !== "chatjs/generated" &&
    !file.startsWith("chatjs/generated/") &&
    !file.startsWith("chatjs/core/gateway/")
  ) &&
  // Companion contents/build are exercised by the packed desktop fixture.
  !file.startsWith("electron/") &&
  !/^(?:node_modules|\.git|\.chatjs|\.next|\.eve|\.output|lib\/db\/migrations)(?:\/|$)/u.test(
    file
  ) &&
  !/^(?:bun\.lockb?|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/u.test(
    file
  ) &&
  !file.endsWith(".tsbuildinfo");

export const readInstallationProject = async (
  directory: string
): Promise<Map<string, Uint8Array>> =>
  await readProjectFiles(directory, comparable);

// Predict compositions on an independently initialized native shell, just as
// create does. Keep whole-tree comparison: copying the actual app's native files
// or excluding all UI files would hide accidental overwrites during add/sync.
const prepareNativeCore = async (
  selection: InstallationSelection
): Promise<Map<string, Uint8Array>> => {
  const { items } = await generateInstallation(selection);
  const native = [
    ...new Set(
      items.flatMap((item) =>
        (item.registryDependencies ?? []).filter((id) =>
          /^[a-z][a-z0-9-]*$/u.test(id)
        )
      )
    ),
  ].toSorted();
  const key = native.join(",");
  const existing = fixtures.get(key);
  if (existing) {
    return existing;
  }
  const directory = await mkdtemp(path.join(tmpdir(), "chatjs-native-parity-"));
  try {
    await scaffoldNativeProject(directory, "bun", []);
    const missing = native.filter(
      (name) =>
        !existsSync(path.join(directory, "components/ui", `${name}.tsx`))
    );
    if (missing.length > 0) {
      await runNativeShadcn(directory, ["add", "--yes", ...missing]);
    }
    await writeAgentConfiguration(directory, {}, { web: true });
    const core = await readInstallationProject(directory);
    fixtures.set(key, core);
    return core;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

const normalize = (source: string) => {
  const value = parseJsonObject(source, "components.json");
  const registries = requireJsonObject(
    value.registries ?? {},
    "component registries"
  );
  delete registries["@chatjs"];
  value.registries = registries;
  return value;
};

const normalizeFile = async (
  file: string,
  bytes: Uint8Array
): Promise<unknown> => {
  const source = new TextDecoder().decode(bytes);
  const encoder = new TextEncoder();
  if (file === "tsconfig.json") {
    return parseJsonObject(source, "tsconfig.json");
  }
  if (file === "package.json" || file === "components.json") {
    return file === "package.json"
      ? parsePackageJson(source)
      : normalize(source);
  }
  if (
    /\.(?:[cm]?[jt]sx?|json|css)$/u.test(file) &&
    !file.startsWith("chatjs/generated/")
  ) {
    const result = await format(file, source, formatConfig);
    if (result.errors.length > 0) {
      throw new Error(`Cannot format parity input: ${file}`);
    }
    return encoder.encode(result.code);
  }
  return bytes;
};

export const compareInstallationProjects = async (
  expected: ProjectFiles,
  actual: ProjectFiles
) =>
  await compareProjects(expected, actual, {
    include: comparable,
    normalize: normalizeFile,
  });

export const verifyStarterSource = async (cwd: string, web: boolean) => {
  const manifest = parsePackageJson(
    await Bun.file(path.join(cwd, "package.json")).text()
  );
  expect(
    Object.keys(manifest.scripts ?? {}).filter(
      (name) => name === "test" || name.startsWith("test:")
    )
  ).toEqual(web ? ["test:types"] : []);
  for (const name of [
    "vitest",
    "@playwright/test",
    "react-test-renderer",
    "vite-tsconfig-paths",
  ]) {
    expect(manifest.devDependencies?.[name]).toBeUndefined();
  }
  const unexpected: string[] = [];
  const inspect = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name === "AGENTS.md" || entry.name === ".agents") {
        unexpected.push(path.relative(cwd, path.join(folder, entry.name)));
        continue;
      }
      if (entry.name.startsWith(".") || entry.name === "node_modules") {
        continue;
      }
      const file = path.join(folder, entry.name);
      if (
        /^(?:tests?|__tests__|fixtures|e2e)$|\.(?:test|spec|e2e|visual|fixture)\.|^(?:playwright|vitest).*\.config\./u.test(
          entry.name
        )
      ) {
        unexpected.push(path.relative(cwd, file));
      } else if (entry.isDirectory()) {
        inspect(file);
      }
    }
  };
  inspect(cwd);
  expect(unexpected).toEqual([]);
};

export const verifyInstallationParity = async (
  cwd: string,
  selection: InstallationSelection,
  name: string
): Promise<void> => {
  await verifyStarterSource(cwd, true);
  const core = await prepareNativeCore(selection);
  const predicted = await renderValidationProject(
    { files: core, primitives: "installed" },
    selection,
    {
      name,
      title: name
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" "),
    }
  );
  // Create finishes the environment sample after installing registry items.
  const hosting = await mkdtemp(path.join(tmpdir(), "chatjs-hosting-parity-"));
  try {
    const sample = path.join(hosting, ".env.example");
    await Bun.write(sample, predicted.files.get(".env.example") ?? "");
    await writeProjectHosting(hosting, selection);
    predicted.files.set(".env.example", await Bun.file(sample).bytes());
    predicted.files.set(
      "HOSTING.md",
      await Bun.file(path.join(hosting, "HOSTING.md")).bytes()
    );
  } finally {
    await rm(hosting, { recursive: true, force: true });
  }
  if (selection.targets?.includes("electron") === true) {
    const bytes = predicted.files.get("tsconfig.json");
    if (!bytes) {
      throw new Error("Missing predicted tsconfig");
    }
    const config = parseJsonObject(
      new TextDecoder().decode(bytes),
      "tsconfig.json"
    );
    config.exclude = [
      ...(isStringArray(config.exclude) ? config.exclude : []),
      "electron",
    ];
    predicted.files.set(
      "tsconfig.json",
      new TextEncoder().encode(JSON.stringify(config))
    );
  }
  const actual = await readInstallationProject(cwd);
  expect(await compareInstallationProjects(predicted.files, actual)).toEqual(
    []
  );
};
