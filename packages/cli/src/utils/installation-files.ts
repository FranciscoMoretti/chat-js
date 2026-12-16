import { readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { preflight } from "./preflight";
import type { Dirent } from "node:fs";

import path from "node:path";

export const ignoredSourceDirectories = new Set([
  "node_modules",
  ".git",
  ".chatjs",
  ".next",
  ".eve",
  ".output",
  ".turbo",
  "dist",
]);

const optionalFile = async (file: string): Promise<Buffer | null> => {
  try {
    return await readFile(file);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
};

const directoryFiles = async (
  cwd: string,
  directory: string,
  ignored?: ReadonlySet<string>
): Promise<string[]> => {
  const entries = await readdir(path.join(cwd, directory), {
    withFileTypes: true,
  });
  const files = await Promise.all(
    entries.map(async (entry: Readonly<Dirent>) => {
      if (entry.isDirectory() && ignored?.has(entry.name) === true) {
        return [];
      }
      const target = `${directory}/${entry.name}`;
      if (entry.isSymbolicLink()) {
        throw new Error(`Invalid or symlinked ChatJS target: ${target}`);
      }
      if (entry.isDirectory()) {
        return await directoryFiles(cwd, target, ignored);
      }
      return [target];
    })
  );
  return files.flat();
};

const optionalDirectoryFiles = async (
  cwd: string,
  directory: string,
  ignored?: ReadonlySet<string>
) => {
  await preflight(cwd, [`${directory}/.ownership-check`]);
  try {
    return await directoryFiles(cwd, directory, ignored);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
};

export { directoryFiles, optionalDirectoryFiles, optionalFile };

// Serialize commands that publish plugin source, registrations and receipts.
// Use exclusive creation so a competing CLI cannot enter on the same checkout.
export const lockInstallation = async (cwd: string) => {
  const file = path.join(cwd, ".chatjs-install.lock");
  try {
    await writeFile(file, String(process.pid), { flag: "wx" });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      throw new Error(
        `Another ChatJS command is writing this project. Retry when it finishes. If it was interrupted, confirm no other command is active before deleting ${file}. Inspect your working tree and run chat-js status --files before retrying.`,
        { cause: error }
      );
    }
    throw error;
  }
  return {
    [Symbol.asyncDispose]: async () => {
      await unlink(file);
    },
  };
};
