import { webApplicationIds } from "../packages/registry/applications";
import { nextHost } from "../packages/web/next-host";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

const root = path.resolve(import.meta.dir, "..");
const host = await nextHost();
const moduleKey = (file: string) => file.replace(/\.[cm]?[jt]sx?$/u, "");
const mounted = new Set([...host.keys()].map(moduleKey));
const layerModules = (layer: string) =>
  new Set(
    [...new Bun.Glob("**/*").scanSync(path.join(root, "packages", layer))].map(
      moduleKey
    )
  );
const web = layerModules("web/next");
const ui = layerModules("ui/next");
const runtime = layerModules("hosting/runtime");
const adapters = "packages/hosting/adapters/";
const adapterModules = layerModules("hosting/adapters");
const adapterRoot = /^packages\/hosting\/adapters\/[^/]+\//u;

// Shared code consumes each application’s validated policy, never its authored model overrides.
const injected =
  /^(?:chatjs\/(?:generated|providers)\/|(?:package\.json|lib\/config|lib\/model-policy|integrations\/database|lib\/db\/schema|lib\/eve\/worker-dependencies)$)/u;
const scan = new Bun.Glob("**/*.{ts,tsx,mts,js,mjs,cjs}");
const product = new RegExp(
  `^(?:apps|@chat-?js)/(?:${webApplicationIds.join("|")})(?:/|$)`,
  "u"
);
const sharedUiAlias = /^@\/(?:chatjs\/ui\/|components\/ui\/|lib\/utils$)/u;
const ignored =
  /(?:^|\/)(?:node_modules|\.output|\.eve|\.next|dist|templates|coverage|test-results)(?:\/|$)/u;

const directories = [
  ...webApplicationIds.map((id) => `apps/${id}`),
  "packages/web",
  "packages/ui",
  "packages/agent",
  "packages/hosting",
  "packages/observability",
  "packages/registry/src/ui",
  "packages/cli/src",
];

const crossesHostBoundary = (directory: string, key: string) =>
  (directory === "packages/agent" && key === "app.config") ||
  (directory !== "packages/web" && web.has(key)) ||
  ((directory === "packages/hosting" || directory === "packages/agent") &&
    ui.has(key));

const crossesBoardBoundary = (file: string, target: string) => {
  const local = target.replace(/^(?:@|apps\/board)\//u, "");
  const domain = file.startsWith("lib/board/");
  const worker = file.startsWith("agent/");
  return (
    ((domain || worker) && /(?:^|\/)app\/api\//u.test(local)) ||
    (worker && /^lib\/(?:db|workspace)\//u.test(local)) ||
    (domain && local.startsWith("agent/"))
  );
};

const crossesRuntimeBoundary = (
  source: string,
  specifier: string,
  target: string
) => {
  const runtimeRoot = "packages/hosting/runtime/";
  const adapter = adapterRoot.exec(source)?.[0];
  if (source.startsWith(runtimeRoot)) {
    // A relative import must resolve in the standalone runtime, even if
    // a host also installs a module at that location.
    return specifier.startsWith(".")
      ? !target.startsWith(runtimeRoot) ||
          !runtime.has(moduleKey(target.slice(runtimeRoot.length)))
      : !specifier.startsWith("node:");
  }
  if (adapter === undefined) {
    return false;
  }
  if (!specifier.startsWith(".")) {
    return /^(?:next(?:\/|$)|@\/)/u.test(specifier);
  }
  // Adapters compile in the app with the runtime installed under lib/.
  if (!target.startsWith(adapter)) {
    return true;
  }
  const key = moduleKey(target.slice(adapter.length));
  return !(
    key === "integrations/database" ||
    (key.startsWith("lib/") && runtime.has(key.slice(4))) ||
    adapterModules.has(moduleKey(target.slice(adapters.length)))
  );
};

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
      const violation = [`${source} imports ${fileName}`];
      if (crossesRuntimeBoundary(source, fileName, target)) {
        return violation;
      }
      if (product.test(target) && !target.startsWith(`${directory}/`)) {
        return violation;
      }
      if (directory === "apps/board" && crossesBoardBoundary(file, target)) {
        return violation;
      }
      if (directory.startsWith("apps/")) {
        return [];
      }
      if (
        file.startsWith("next/") &&
        (fileName.startsWith("@/") || fileName.startsWith("."))
      ) {
        const local = fileName.startsWith("@/")
          ? fileName.slice(2)
          : path.posix.join(path.posix.dirname(file.slice(5)), fileName);
        const key = moduleKey(local);
        const resolvedKey = mounted.has(key) ? key : `${key}/index`;
        if (
          crossesHostBoundary(
            directory,
            mounted.has(resolvedKey) ? resolvedKey : key
          )
        ) {
          return violation;
        }
        return mounted.has(resolvedKey) || injected.test(key) ? [] : violation;
      }
      if (
        fileName.startsWith("@/") &&
        !(
          directory === "packages/registry/src/ui" &&
          sharedUiAlias.test(fileName)
        )
      ) {
        return violation;
      }
      return [];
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
