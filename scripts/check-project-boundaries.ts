import { readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

const root = path.resolve(import.meta.dir, "..");
const publicStarterFiles = new Set([
  "apps/chat/starter-config",
  "apps/chat/template-appearance",
  "apps/board/agent-preset.json",
  "apps/board/template-source",
]);
const scan = new Bun.Glob("**/*.{ts,tsx,mts,js,mjs,cjs}");
const product =
  /^(?:apps\/(?:chat|board)(?:\/|$)|@chat-?js\/(?:chat|board)(?:\/|$))/u;
const sharedUiAlias = /^@\/(?:chatjs\/ui\/|components\/ui\/|lib\/utils$)/u;
const ignored =
  /(?:^|\/)(?:node_modules|\.eve|\.next|dist|templates|coverage|test-results)(?:\/|$)/u;

const directories = [
  "packages/agent",
  "packages/hosting",
  "packages/registry/src/ui",
  "packages/cli/src",
];

const checkFile = async (
  directory: string,
  file: string
): Promise<string[]> => {
  const source = path.posix.join(directory, file);
  const contents = await readFile(path.resolve(root, source), "utf-8");
  return ts
    .preProcessFile(contents, true, true)
    .importedFiles.flatMap(({ fileName }) => {
      const target = fileName.startsWith(".")
        ? path.posix.join(path.posix.dirname(source), fileName)
        : fileName;
      if (
        fileName.startsWith("@/") &&
        !(
          directory === "packages/registry/src/ui" &&
          sharedUiAlias.test(fileName)
        )
      ) {
        return [`${source} imports ${fileName}`];
      }
      const publicEntry =
        directory === "packages/cli/src" &&
        publicStarterFiles.has(target.replace(/\.[cm]?tsx?$/u, ""));
      return product.test(target) && !publicEntry
        ? [`${source} imports ${fileName}`]
        : [];
    });
};

const files = directories.flatMap((directory) =>
  [...scan.scanSync(path.join(root, directory))]
    .filter(
      (file) =>
        !ignored.test(file) && !/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file)
    )
    .map(async (file) => await checkFile(directory, file))
);
const checkedFiles = await Promise.all(files);
const violations = checkedFiles.flat();
if (violations.length) {
  throw new Error(
    `Project modules depend on application internals:\n${violations.toSorted().join("\n")}`
  );
}
