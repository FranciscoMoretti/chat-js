import { copyFile, mkdir } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import type { PackageManager } from "#cli/types";
import { directoryFiles } from "#cli/utils/installation-files";
import { shouldCopyElectronFile } from "./scaffold-content";
import { requireTemplateDir } from "./template-directory";

export const needsDesktopCompanion = (
  plugins: readonly {
    readonly files: readonly string[];
    readonly requiresCapabilities?: readonly string[];
  }[]
): boolean =>
  plugins.some(
    (plugin) =>
      plugin.requiresCapabilities?.includes("desktop") === true &&
      plugin.files.includes("app/(auth)/device-login/protocol.ts")
  );

export const installedDesktopSources = (
  plugins: Parameters<typeof needsDesktopCompanion>[0],
  receipt: Readonly<Record<string, string>>
) =>
  needsDesktopCompanion(plugins)
    ? Object.keys(receipt).filter((file) => file.startsWith("electron/"))
    : [];

// Enumerate the template, never the destination. User files, dependencies,
// package locks and build output remain outside the installation receipt.
const templateSources = async () => {
  const template = requireTemplateDir("electron");
  const sources = await directoryFiles(path.dirname(template), "electron");
  return sources.filter((source) =>
    shouldCopyElectronFile(path.relative("electron", source))
  );
};

export const desktopCompanionTargets = async (
  manager: PackageManager
): Promise<string[]> => [
  ...(await templateSources()),
  ...(manager === "pnpm" ? ["electron/pnpm-workspace.yaml"] : []),
];

export const copyDesktopCompanion = async (cwd: string) => {
  const directory = path.dirname(requireTemplateDir("electron"));
  for (const source of await templateSources()) {
    const target = path.join(cwd, source);
    // oxlint-disable-next-line no-await-in-loop -- Rollback must not race outstanding copies.
    await mkdir(path.dirname(target), { recursive: true });
    // oxlint-disable-next-line no-await-in-loop -- Never replace a file created after preflight.
    await copyFile(
      path.join(directory, source),
      target,
      constants.COPYFILE_EXCL
    );
  }
};
