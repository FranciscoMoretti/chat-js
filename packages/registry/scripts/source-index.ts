import { composerSchema } from "../metadata";
import { format } from "oxfmt";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dir, "../src");
const excluded =
  /(?:^|\/)(?:[._][^/]*|node_modules|fixtures|tests?)(?:\/|$)|\.(?:test|spec|visual|stories|radix|ui-sdk|native)\.[jt]sx?$/u;
const source = /\.(?:[jt]sx?|css)$/u;

const discover = async (kind: "plugins" | "tools") => {
  const base = path.join(root, kind);
  const directories = await readdir(base, { withFileTypes: true });
  const folders = directories
    .filter((item) => item.isDirectory() && !excluded.test(item.name))
    .map(({ name }) => name)
    .toSorted();
  const entries = await Promise.all(
    folders.map(async (name) => {
      const folder = path.join(base, name);
      const children = await readdir(folder, {
        recursive: true,
        withFileTypes: true,
      });
      const files = children
        .filter((file) => file.isFile())
        .map((file) =>
          path
            .relative(folder, path.join(file.parentPath, file.name))
            .replaceAll("\\", "/")
        )
        .filter(
          (file) =>
            (source.test(file) ||
              (kind === "plugins" && file === "src/README.md")) &&
            !excluded.test(file) &&
            (kind === "plugins"
              ? file.startsWith("src/") ||
                file.startsWith("adapters/") ||
                file.startsWith("integrations/")
              : file !== "manifest.ts")
        )
        .toSorted();
      return [name, files] as const;
    })
  );
  return Object.fromEntries(entries);
};

// The catalog also runs in Create's browser bundle. Only the build reads the filesystem.
export const syncSourceIndex = async (check = false) => {
  const file = path.join(root, "source-files.generated.json");
  const plugins = await discover("plugins");
  const tools = await discover("tools");
  const composers = await Promise.all(
    Object.keys(tools).map(async (id) => {
      const folder = path.join(root, "tools", id);
      const entries = await readdir(folder, { withFileTypes: true });
      if (
        !entries.some(
          (entry) => entry.name === "composer.json" && entry.isFile()
        )
      ) {
        return [];
      }
      const input = await readFile(path.join(folder, "composer.json"), "utf-8");
      return [[id, composerSchema.parse(JSON.parse(input))] as const];
    })
  );
  const index = {
    plugins,
    tools,
    composers: Object.fromEntries(composers.flat()),
  };
  const { code } = await format(file, JSON.stringify(index));
  const current = await readFile(file, "utf-8").catch((error: unknown) => {
    if (!(
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    )) {
      throw error;
    }
  });
  if (current === code) {
    return false;
  }
  if (check) {
    throw new Error("Registry sources changed. Run bun demo:sync.");
  }
  await writeFile(file, code);
  return true;
};
if (import.meta.main) {
  await syncSourceIndex(process.argv.includes("--check"));
}
