import { spawnSync } from "node:child_process";
import {
  appendFile,
  lstat,
  mkdtemp,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { z } from "zod";
import installedBoard from "@vercel/board/package.json";
import { configureFactoryAgent } from "./factory-agent.mts";
import { configureAppIcons } from "./configure-app-icons.mts";

// Move previous UI files out of the Next route and TypeScript source trees.
const inspectorPaths = [
  "app/board/[[...path]]/route.ts",
  "integrations/factory/inspector/board-search.tsx",
  "integrations/factory/inspector/browser-image.tsx",
  "integrations/factory/inspector/environment.ts",
  "integrations/factory/inspector/factory.patch",
  "integrations/factory/inspector/plugin.css",
  "scripts/build-factory-inspector.mjs",
  "scripts/prepare-factory-inspector.mjs",
];
const archiveInspectorFiles = async () => {
  const found = await Promise.all(
    inspectorPaths.map(async (file) => {
      try {
        await lstat(file);
        return file;
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "ENOENT"
        )
          return null;
        throw error;
      }
    })
  );
  const files = found.filter((file) => file !== null);
  if (files.length === 0) return;
  const root = ".factory-ui-backup";
  await mkdir(root, { recursive: true });
  const backup = await mkdtemp(root + "/previous-");
  await Promise.all(
    files.map(async (file) => {
      await rename(file, backup + "/" + file.replaceAll("/", "--") + ".bak");
    })
  );
  console.log("Previous Factory UI files saved in " + backup);
};

const flags = process.argv.slice(2);
const readOption = (name: string) => {
  const index = flags.indexOf(name);
  if (index === -1) return undefined;
  const value = flags[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }
  flags.splice(index, 2);
  return value;
};
const input = readOption("--agent");
const boardBackend = z
  .enum(["managed", "postgres"])
  .parse(readOption("--board-backend") ?? "managed");
if (flags.length) {
  throw new Error(
    "Usage: bun scripts/install-factory.mts [--agent JSON] [--board-backend managed|postgres]"
  );
}

const workerManifest = JSON.parse(
  await readFile("integrations/factory/package.json", "utf-8")
);
if (workerManifest.dependencies["@vercel/board"] !== installedBoard.version) {
  throw new Error("Factory and its worker must use the same Board release.");
}

const worker = spawnSync(
  process.execPath,
  ["install", "--cwd", "integrations/factory", "--frozen-lockfile"],
  { stdio: "inherit" }
);
if (worker.error) throw worker.error;
if (worker.status !== 0)
  throw new Error("Could not install the pinned Factory dependencies.");

await archiveInspectorFiles();
await configureFactoryAgent(input);
await configureAppIcons(process.cwd());
await Promise.all([
  ["installed-board-search", "export const installedBoardSearch = undefined;\n"],
  ["installed-board-plugins", "export const installedBoardPlugins = [];\n"],
].map(async ([name, source]) => {
  await writeFile(`chatjs/generated/${name}.ts`, source, { flag: "wx" })
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
}));
const legacyPatchTool = "integrations/factory/agent/tools/apply_patch.ts";
const legacyPatchSource = await readFile(legacyPatchTool, "utf-8").catch(
  (error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  }
);
if (
  legacyPatchSource?.trim() ===
  'export { apply_patch as default } from "eve/extensions/code/tools";'
) {
  await rm(legacyPatchTool, { force: true });
}

const manifest = JSON.parse(await readFile("package.json", "utf-8"));
manifest.engines = { ...manifest.engines, node: ">=24" };
const legacyInspectorBuild = "bun scripts/build-factory-inspector.mjs && ";
while (manifest.scripts.build?.startsWith(legacyInspectorBuild)) {
  manifest.scripts.build = manifest.scripts.build.slice(legacyInspectorBuild.length);
}
manifest.scripts.dev = "node scripts/dev-factory.mts";
manifest.scripts["factory:seed"] =
  "node --env-file=.env.local scripts/seed-factory-board.ts";

const config = await readFile("application.config.ts", "utf-8");
const configured = config.replace(
  /^  boardBackend: "(managed|postgres)",$/mu,
  `  boardBackend: "${boardBackend}",`
);

const vercel = JSON.parse(await readFile("vercel.json", "utf-8"));
const schedulerRoute = "app/api/board-scheduler/route.ts";
if (boardBackend === "postgres") {
  vercel.functions ??= {};
  vercel.functions[schedulerRoute] = {
    experimentalTriggers: [
      { type: "queue/v2beta", topic: "factory-board", retryAfterSeconds: 30 },
    ],
  };
} else if (vercel.functions) {
  delete vercel.functions[schedulerRoute];
  if (Object.keys(vercel.functions).length === 0) delete vercel.functions;
}
const env = [
  "",
  "# Factory model overrides (use an ID from the installed gateway).",
  "# FACTORY_MODEL=",
  "# Context size allocated by your model server. When the catalog has no size, Factory uses 16384.",
  "# FACTORY_MODEL_CONTEXT_WINDOW_TOKENS=",
  "",
  "# Factory Board development",
  ...(boardBackend === "postgres"
    ? [
        "# Board shares DATABASE_URL in its factory_board schema.",
        "# Set this only to use a separate database for Board.",
        "# FACTORY_BOARD_DATABASE_URL=",
        "# Board file storage uses the private Files SDK provider configured above.",
        "# Set to 1 for a temporary SQLite Board instead.",
        "FACTORY_LOCAL_BOARD=0",
      ]
    : [
        "# Run a SQLite Board locally. Hosted deployments use your team's Vercel Board.",
        "FACTORY_LOCAL_BOARD=1",
      ]),
  "# Generate a separate development secret with openssl rand -base64 32.",
  "FACTORY_BOARD_SECRET=",
  "FACTORY_WORKER_PORT=3001",
  "",
].join("\n");

const envExample = (await readFile(".env.example", "utf-8")).replace(
  /^# --- Auth \(pick ≥1\) ---$/mu,
  "# --- Board account sign-in (configure your selected OAuth providers) ---"
);
const databaseIntegration = "integrations/database.ts";
const boardSchema = '"./integrations/factory/lib/account-schema.ts"';
const dbConfig = await readFile(databaseIntegration, "utf-8");
if (!dbConfig.includes(boardSchema)) {
  const registered = dbConfig.replace(
    /\.\.\.installedDatabaseSchemas,?\s*\]/u,
    `...installedDatabaseSchemas, ${boardSchema}]`
  );
  if (registered === dbConfig)
    throw new Error("Could not register the Factory account schema.");
  await writeFile(databaseIntegration, registered);
}
const migration = spawnSync(
  process.execPath,
  ["run", "db:generate", "--name", "factory_accounts"],
  { stdio: "inherit" }
);
if (migration.error) throw migration.error;
if (migration.status !== 0)
  throw new Error("Could not generate the Factory account migration.");

await Promise.all([
  writeFile("application.config.ts", configured),
  writeFile("chatjs/application.json", JSON.stringify({ kind: "board" }) + "\n"),
  writeFile("package.json", JSON.stringify(manifest, null, 2) + "\n"),
  appendFile(".gitignore", "\n.board/\n.eve/\n.factory-ui-backup/\n"),
  writeFile(".env.example", envExample + env),
  writeFile("vercel.json", JSON.stringify(vercel, null, 2) + "\n"),
]);
console.log(
  "Factory is installed. Configure .env.local, then run bun run setup and bun run dev."
);
