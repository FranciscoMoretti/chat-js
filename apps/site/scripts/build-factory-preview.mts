import { build, write } from "bun";
import { mkdir, readFile, rename } from "node:fs/promises";
import nodePath from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import board from "../public/create/factory/factory-board.json";
import tsconfig from "../tsconfig.json";
import "./sync-create-appearance.mts";

interface BuildTools {
  withFactoryInspector: (
    output: string,
    patch: string,
    bundle: (staging: string) => Promise<void>
  ) => Promise<void>;
  compileFactoryCss: (input: string, from: string) => Promise<string>;
  factoryLayout: (staging: string) => Promise<string>;
}

const site = fileURLToPath(new URL("../", import.meta.url));
const preview = nodePath.join(site, "components/create-preview");
const cache = nodePath.join(site, ".factory-inspector");
const assets = nodePath.join(site, "public/create/factory/preview");
const previewSources = {
  "chatjs/ui/search/search-results-view.tsx":
    "packages/registry/src/ui/search/search-results-view.tsx",
  "integrations/factory/inspector/board-search.tsx":
    "packages/registry/src/plugins/board-search/src/board-search.tsx",
  "chatjs/plugins/image-viewer/image-modal.tsx":
    "packages/registry/src/plugins/image-viewer/src/image-modal.tsx",
  "components/chat/chat-composer.tsx":
    "apps/chat/components/chat/chat-composer.tsx",
  "components/composer/prompt-form.tsx":
    "apps/chat/components/composer/prompt-form.tsx",
};

const source = (path: string) => {
  const artifact = board.files.find((entry) => entry.path === path);
  if (!artifact) {
    throw new Error(`Factory registry is missing ${path}`);
  }
  return artifact.content;
};

const put = async (path: string, content: string) => {
  await mkdir(nodePath.dirname(path), { recursive: true });
  await write(path, content);
};

const helper = nodePath.join(cache, "prepare-factory-inspector.mjs");
const patch = nodePath.join(cache, "factory.patch");
await Promise.all([
  put(helper, source("scripts/prepare-factory-inspector.mjs")),
  put(patch, source("integrations/factory/inspector/factory.patch")),
]);

const isBuildTools = (value: unknown): value is BuildTools =>
  typeof value === "object" &&
  value !== null &&
  "withFactoryInspector" in value &&
  typeof value.withFactoryInspector === "function" &&
  "compileFactoryCss" in value &&
  typeof value.compileFactoryCss === "function" &&
  "factoryLayout" in value &&
  typeof value.factoryLayout === "function";

const builder: unknown = await import(pathToFileURL(helper).href);
if (!isBuildTools(builder)) {
  throw new Error("The Factory Inspector build tools are missing.");
}
await builder.withFactoryInspector(cache, patch, async (staging) => {
  // Stage shared source with the preview aliases. The exported Board gets
  // these modules directly from the native scaffold and its selected registry.
  const stagedModules = [
    ...(await Promise.all(
      Object.entries(previewSources).map(async ([path, file]) => ({
        path,
        content: await readFile(
          nodePath.resolve(site, "../../", file),
          "utf-8"
        ),
      }))
    )),
    ...board.files.filter(({ path }) =>
      [
        "application.config.ts",
        "integrations/factory/inspector/browser-image.tsx",
        "integrations/factory/inspector/environment.ts",
      ].includes(path)
    ),
  ];
  const aliases: Record<string, string[]> = Object.fromEntries(
    Object.entries(tsconfig.compilerOptions.paths).map(([alias, paths]) => [
      alias,
      paths.map((path) => nodePath.resolve(site, path)),
    ])
  );
  const factoryPrimitives = {
    avatar: "elements",
    badge: "elements",
    button: "button",
    "context-menu": "menus",
    "dropdown-menu": "menus",
    input: "elements",
    popover: "popover",
    toggle: "toggle",
  };
  for (const [component, module] of Object.entries(factoryPrimitives)) {
    aliases[`@/components/ui/${component}`] = [
      nodePath.join(preview, `factory-preview-${module}.tsx`),
    ];
  }
  for (const { path } of stagedModules) {
    aliases[`@/${path.replace(/\.tsx?$/u, "")}`] = [
      nodePath.join(staging, path),
    ];
  }
  aliases["@/integrations/factory/inspector/menu-activation"] = [
    nodePath.join(preview, "factory-menu-activation.ts"),
  ];
  const browserImage = nodePath.join(
    staging,
    "integrations/factory/inspector/browser-image.tsx"
  );
  const runtime = nodePath.join(preview, "factory-preview-runtime.tsx");
  await Promise.all([
    ...stagedModules.map(async ({ path: file, content }) => {
      await put(nodePath.join(staging, file), content);
    }),
    put(
      nodePath.join(staging, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { jsx: "react-jsx", paths: aliases },
      })
    ),
    put(
      nodePath.join(staging, "entry.ts"),
      `
      import { registerFactoryPreview } from ${JSON.stringify(runtime)};
      import { configureInspectorEnvironment, updateInspectorPlugins } from "@/integrations/factory/inspector/environment";
      registerFactoryPreview({
        configureInspectorEnvironment,
        updateInspectorPlugins,
        load: () => import("./src/inspect/app/main"),
      });
    `
    ),
  ]);

  const result = await build({
    entrypoints: [nodePath.join(staging, "entry.ts")],
    tsconfig: nodePath.join(staging, "tsconfig.json"),
    target: "browser",
    format: "esm",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    plugins: [
      {
        name: "factory-preview-image",
        setup(bundle) {
          bundle.onResolve({ filter: /^next\/image$/u }, () => ({
            path: browserImage,
          }));
        },
      },
    ],
    minify: true,
  });
  const js = result.outputs.find(({ path }) => path.endsWith(".js"));
  if (!result.success || !js) {
    throw new Error(
      `Could not bundle the Factory preview: ${result.logs.map(({ message }) => message).join("\n")}`
    );
  }

  const style = nodePath.join(site, "app/create/preview/preview.css");
  const factoryCss = source(
    "integrations/factory/inspector/plugin.css"
  ).replace(/^@source[^\n]+\n/u, "");
  const css = await builder.compileFactoryCss(
    [
      "@layer theme, base, board, components, utilities;",
      `@reference ${JSON.stringify(style)};`,
      '@import "tailwindcss/utilities.css" source(none);',
      `@source ${JSON.stringify(staging)};`,
      `@layer board { ${await builder.factoryLayout(staging)} }`,
      factoryCss,
    ].join("\n"),
    style
  );
  const bundleStyles = await Promise.all(
    result.outputs
      .filter(({ path }) => path.endsWith(".css"))
      .map(async (entry) => await entry.text())
  );
  const jsPath = nodePath.join(staging, "app.js");
  const cssPath = nodePath.join(staging, "layout.css");
  await Promise.all([
    write(jsPath, js),
    write(cssPath, [...bundleStyles, css].join("\n")),
  ]);
  await mkdir(assets, { recursive: true });
  await rename(cssPath, nodePath.join(assets, "layout.css"));
  await rename(jsPath, nodePath.join(assets, "app.js"));
});
