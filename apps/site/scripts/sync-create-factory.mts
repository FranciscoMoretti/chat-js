import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "oxfmt";
import ts from "typescript";
import { z } from "zod";
import installedBoard from "@vercel/board/package.json";
import formatter from "../../../oxfmt.config";
import sitePackage from "../package.json";
import worker from "../public/create/factory/factory-worker.json";

const version = sitePackage.dependencies["@vercel/board"];
const boardPin = `@vercel/board@${version}`;
const check = process.argv.includes("--check");
if (installedBoard.version !== version) {
  throw new Error(
    `Factory preview has Board ${installedBoard.version}, expected ${version}. Run bun install.`
  );
}

const fromRoot = (path: string) => new URL(`../../../${path}`, import.meta.url);
const output = (name: string) =>
  new URL(`../public/create/factory/${name}.json`, import.meta.url);
const sourceFile = async (path: string) => ({
  type: "registry:file",
  path,
  target: `~/${path}`,
  content: await readFile(fromRoot(`apps/chat/${path}`), "utf-8"),
});

const hostFiles = await Promise.all(
  [
    "app/api/health/route.ts",
    "chatjs/plugins/search/search-command.tsx",
    "components/ai-elements/response.tsx",
    "components/attachment-card-view.tsx",
    "components/chat/chat-account.tsx",
    "components/chat/chat-composer.tsx",
    "components/composer/prompt-form.tsx",
    "lib/auth.ts",
    "lib/eve/connection-options.ts",
    "lib/url.ts",
  ].map(sourceFile)
);
const runtimeFiles = [
  ...hostFiles,
  {
    type: "registry:file",
    path: "lib/eve/readiness-workers.ts",
    target: "~/lib/eve/readiness-workers.ts",
    content:
      'import { application } from "../../application.config";\n\nexport const readinessWorkers = Object.keys(application.workers);\n',
  },
];
const scaffoldDirectory = new URL("../factory-scaffold/", import.meta.url);
const uiDirectory = new URL("../components/factory-board/", import.meta.url);
const scan = async (pattern: string, directory: URL) => {
  const files = await Array.fromAsync(
    new Bun.Glob(pattern).scan({
      cwd: fileURLToPath(directory),
      onlyFiles: true,
    })
  );
  return files.toSorted();
};
const templateSuffix = ".template";
const templates = await scan(`**/*${templateSuffix}`, scaffoldDirectory);
const uiFiles = await scan("**/*.{ts,tsx}", uiDirectory);
const registryFile = async (path: string, url: URL) => ({
  type: "registry:file",
  path,
  target: `~/${path}`,
  content: await readFile(url, "utf-8"),
});
const factoryFiles = await Promise.all([
  ...templates.map(
    async (file) =>
      await registryFile(
        file.slice(0, -templateSuffix.length),
        new URL(file, scaffoldDirectory)
      )
  ),
  ...uiFiles.map(
    async (file) =>
      await registryFile(
        `components/factory-board/${file}`,
        new URL(file, uiDirectory)
      )
  ),
]);
const workerFile = (path: string) => {
  const file = worker.files.find(
    (entry) => entry.path === `integrations/factory/${path}`
  );
  if (!file) {
    throw new Error(`Missing Factory worker ${path}.`);
  }
  return file;
};
const manifest = z
  .looseObject({
    dependencies: z.record(z.string(), z.string()),
  })
  .parse(JSON.parse(workerFile("package.json").content));
manifest.dependencies["@vercel/board"] = version;
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
const currentLock = z.object({
  workspaces: z.object({
    "": z.object({
      dependencies: z.object({ "@vercel/board": z.literal(version) }),
    }),
  }),
  packages: z.object({
    "@vercel/board": z.tuple([z.literal(boardPin)]).rest(z.unknown()),
  }),
});
const parseLock = (source: string): unknown => {
  const lock = ts.parseConfigFileTextToJson("bun.lock", source);
  const { error } = lock;
  if (error !== undefined) {
    throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  }
  return lock.config;
};
const lockFile = workerFile("bun.lock");
let lockText = lockFile.content;
if (!currentLock.safeParse(parseLock(lockText)).success) {
  if (check) {
    throw new Error(
      "The Factory worker lockfile is stale. Run the Factory registry sync."
    );
  }
  const staging = await mkdtemp(
    nodePath.join(tmpdir(), "chatjs-factory-worker-")
  );
  try {
    await Promise.all([
      writeFile(nodePath.join(staging, "package.json"), manifestText),
      writeFile(nodePath.join(staging, "bun.lock"), lockText),
    ]);
    const install = Bun.spawn(
      [process.execPath, "install", "--lockfile-only"],
      {
        cwd: staging,
        stdout: "inherit",
        stderr: "inherit",
      }
    );
    if ((await install.exited) !== 0) {
      throw new Error("Could not update the Factory worker lockfile.");
    }
    lockText = await readFile(nodePath.join(staging, "bun.lock"), "utf-8");
    currentLock.parse(parseLock(lockText));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

const items = {
  "factory-board": {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    type: "registry:item",
    name: "factory-board",
    title: "Factory Board interface",
    description:
      "The ChatJS Factory Board interface, server routes, and application configuration.",
    dependencies: [boardPin],
    registryDependencies: ["context-menu", "toggle"],
    files: [...factoryFiles, ...runtimeFiles],
  },
  "factory-worker": {
    ...worker,
    files: worker.files.map((file) => {
      if (file === lockFile) {
        return { ...file, content: lockText };
      }
      if (file.path === "integrations/factory/package.json") {
        return { ...file, content: manifestText };
      }
      return file;
    }),
  },
};

const generated = await Promise.all(
  Object.entries(items).map(async ([name, item]) => {
    const { code: source, errors } = await format(
      `${name}.json`,
      JSON.stringify(item),
      formatter
    );
    if (errors.length > 0) {
      throw new Error(`Could not format ${name}.`);
    }
    return { name, target: output(name), source };
  })
);

const companionItems = await Promise.all([
  readFile(output("factory-agent"), "utf-8"),
  readFile(
    new URL("../public/create/appearance.json", import.meta.url),
    "utf-8"
  ),
]);
const release = createHash("sha256")
  .update(
    JSON.stringify([
      ...generated.map(({ source }) => source),
      ...companionItems,
    ])
  )
  .digest("hex");
await Promise.all(
  [
    ...generated,
    {
      name: "Factory registry revision",
      target: new URL("revision.generated.json", scaffoldDirectory),
      source: `${JSON.stringify({ release }, null, 2)}\n`,
    },
  ].map(async ({ name, target, source }) => {
    if (!check) {
      await writeFile(target, source);
    } else if ((await readFile(target, "utf-8")) !== source) {
      throw new Error(
        `${name} is stale. Run bun --cwd apps/site run sync:create.`
      );
    }
  })
);
