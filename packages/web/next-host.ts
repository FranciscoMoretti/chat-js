import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packagesRoot = fileURLToPath(new URL("../", import.meta.url));
const mounts = [
  { source: "ui/next", target: "" },
  { source: "web/next", target: "" },
  { source: "agent/next", target: "" },
  { source: "hosting/next", target: "" },
  { source: "hosting/runtime", target: "lib" },
  { source: "hosting/adapters/eve", target: "" },
  { source: "hosting/adapters/pino", target: "" },
  { source: "hosting/adapters/postgres", target: "" },
];

/** Source is compiled inside each app, including the standalone CLI output.
 * A layer owns its install paths. Overlaps indicate a composition error. */
export const nextHost = async (): Promise<Map<string, string>> => {
  const layers = await Promise.all(
    mounts.map(async ({ source, target: prefix }) => {
      const root = path.join(packagesRoot, source);
      const entries = await readdir(root, {
        recursive: true,
        withFileTypes: true,
      });
      return await Promise.all(
        entries
          .filter(
            (entry) =>
              entry.isFile() &&
              /\.(?:[cm]?[jt]sx?|json|css)$/u.test(entry.name) &&
              !entry.name.startsWith(".")
          )
          .map(async (entry) => {
            const file = path.join(entry.parentPath, entry.name);
            const target = path.posix.join(
              prefix,
              path.relative(root, file).split(path.sep).join("/")
            );
            return [target, await readFile(file, "utf-8")] as const;
          })
      );
    })
  );
  const files = new Map<string, string>([
    [
      "lib/eve/project-agent.ts",
      await readFile(
        new URL("../agent/scaffold/lib/eve/project-agent.ts", import.meta.url),
        "utf-8"
      ),
    ],
    [
      "chatjs/core/hosting/worker.mts",
      await readFile(
        new URL("../hosting/worker.mts", import.meta.url),
        "utf-8"
      ),
    ],
  ]);
  for (const [file, source] of layers.flat()) {
    if (files.has(file)) {
      throw new Error(`Conflicting host sources for ${file}`);
    }
    files.set(file, source);
  }
  return files;
};
