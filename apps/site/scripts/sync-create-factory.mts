import { readFile, writeFile } from "node:fs/promises";
import { format } from "oxfmt";
import formatter from "../../../oxfmt.config";
import board from "../public/create/factory/factory-board.json";

const fromRoot = (path: string) => new URL(`../../../${path}`, import.meta.url);
const output = (name: string) =>
  new URL(`../public/create/factory/${name}.json`, import.meta.url);
const sourceFile = async (path: string, source: string) => ({
  type: "registry:file",
  path,
  target: `~/${path}`,
  content: await readFile(fromRoot(source), "utf-8"),
});

const sharedFiles = await Promise.all([
  sourceFile(
    "chatjs/plugins/search/search-command.tsx",
    "packages/registry/src/plugins/search/src/search-command.tsx"
  ),
  sourceFile(
    "chatjs/plugins/search/search-results-view.tsx",
    "packages/registry/src/plugins/search/src/search-results-view.tsx"
  ),
  sourceFile(
    "chatjs/plugins/image-viewer/image-modal.tsx",
    "packages/registry/src/plugins/image-viewer/src/image-modal.tsx"
  ),
  ...[
    "components/chat/chat-composer.tsx",
    "components/composer/prompt-form.tsx",
  ].map(async (path) => await sourceFile(path, `apps/chat/${path}`)),
]);
const hostFiles = await Promise.all([
  ...[
    "app/api/health/route.ts",
    "lib/auth.ts",
    "lib/eve/connection-options.ts",
    "lib/url.ts",
  ].map(async (path) => await sourceFile(path, `apps/chat/${path}`)),
  sourceFile(
    "integrations/factory/inspector/browser-image.tsx",
    "apps/site/components/create-preview/browser-image.tsx"
  ),
]);
const workerSelection = {
  type: "registry:file",
  path: "lib/eve/readiness-workers.ts",
  target: "~/lib/eve/readiness-workers.ts",
  content:
    'import { application } from "../../application.config";\n\nexport const readinessWorkers = Object.keys(application.workers);\n',
};
const runtimeFiles = [...hostFiles, workerSelection];
const runtimePaths = new Set(runtimeFiles.map(({ path }) => path));
const items = {
  "factory-board": {
    ...board,
    files: [
      ...board.files.filter(({ path }) => !runtimePaths.has(path)),
      ...runtimeFiles,
    ],
  },
  "factory-shared-ui": {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    type: "registry:item",
    name: "factory-shared-ui",
    title: "Shared Search, composer and image viewer",
    description:
      "ChatJS application and registry UI used by the Factory Inspector.",
    files: sharedFiles,
    registryDependencies: [
      "@chatjs/video-viewer",
      "@chatjs/spreadsheet-viewer",
    ],
  },
};

await Promise.all(
  Object.entries(items).map(async ([name, item]) => {
    const target = output(name);
    const { code: source, errors } = await format(
      `${name}.json`,
      JSON.stringify(item),
      formatter
    );
    if (errors.length > 0) {
      throw new Error(`Could not format ${name}.`);
    }
    if (process.argv.includes("--check")) {
      if ((await readFile(target, "utf-8")) !== source) {
        throw new Error(
          `${name} is stale. Run bun apps/site/scripts/sync-create-factory.mts.`
        );
      }
    } else {
      await writeFile(target, source);
    }
  })
);
