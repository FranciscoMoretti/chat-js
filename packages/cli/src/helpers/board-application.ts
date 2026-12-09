import { appendFile, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { eveItemIdSchema } from "../../../registry/eve-catalog";
import type { BoardAppSelection } from "../../../registry/board-app-selection";
import { scaffoldBoardTemplate } from "./scaffold";
import { runNativeShadcn } from "./initialize-shadcn";
import {
  isStringArray,
  parseJsonObject,
  requireJsonObject,
} from "./json-object";
import { runCommand } from "#cli/utils/run-command";
import { installEveIntegrations } from "./eve-integrations";
import type { EveSources } from "./eve-integrations";
import type { AgentRecipe } from "./agent-recipe";
import type { ReadonlyInput } from "./readonly-input";

import { workerRoot as boardWorkerPath } from "../../../../apps/board/scaffold/lib/eve/worker-root";

export { workerRoot as boardWorkerPath } from "../../../../apps/board/scaffold/lib/eve/worker-root";
export const boardWorkerFiles = [
  `${boardWorkerPath}/package.json`,
  `${boardWorkerPath}/bun.lock`,
] as const;

const writeJson = async (file: string, value: unknown) => {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
};

const readWorkerDependencies = async (cwd: string) => {
  const manifest = parseJsonObject(
    await readFile(path.join(cwd, boardWorkerFiles[0]), "utf-8"),
    "Board worker package manifest"
  );
  return z
    .object({ "@vercel/board": z.string(), eve: z.string() })
    .parse(manifest.dependencies);
};

export const configureBoardApplication = async (
  cwd: string,
  app: ReadonlyInput<BoardAppSelection>,
  recipe?: AgentRecipe
): Promise<void> => {
  // The fresh base template includes Chat's worker. Board supplies its own.
  await Promise.all([
    rm(path.join(cwd, "agent"), { recursive: true, force: true }),
    rm(path.join(cwd, "lib/eve/installed-tools.test.ts"), { force: true }),
  ]);
  await scaffoldBoardTemplate(cwd);
  if (!recipe) {
    await runNativeShadcn(cwd, ["add", "--yes", "--overwrite", "context-menu"]);
  }
  const configPath = path.join(cwd, "application.config.ts");
  const config = await readFile(configPath, "utf-8");
  const backendSetting = 'boardBackend: "managed",';
  if (!config.includes(backendSetting)) {
    throw new Error("Board template is missing its default backend setting.");
  }
  const manifestPath = path.join(cwd, "package.json");
  const deployPath = path.join(cwd, "vercel.json");
  const manifest = parseJsonObject(
    await readFile(manifestPath, "utf-8"),
    "Package manifest"
  );
  if (!recipe) {
    const dependencies = requireJsonObject(
      manifest.dependencies,
      "Dependencies"
    );
    const workerDependencies = await readWorkerDependencies(cwd);
    dependencies["@vercel/board"] = workerDependencies["@vercel/board"];
    dependencies.eve = workerDependencies.eve;
  }
  const scripts = requireJsonObject(manifest.scripts, "Scripts");
  scripts.dev = "node scripts/dev-factory.mts";
  if (app.hosting === "self-hosted") {
    scripts["factory:build"] = "node scripts/dev-factory.mts --build";
    scripts.start = "node scripts/dev-factory.mts --production";
  }
  scripts["factory:seed"] =
    "node --env-file=.env.local scripts/seed-factory-board.ts";

  const deployment = parseJsonObject(
    await readFile(deployPath, "utf-8"),
    "Vercel configuration"
  );
  if (app.backend === "postgres" && app.hosting !== "self-hosted") {
    deployment.functions = {
      "app/api/board-scheduler/route.ts": {
        experimentalTriggers: [
          {
            type: "queue/v2beta",
            topic: "factory-board",
            retryAfterSeconds: 30,
          },
        ],
      },
    };
  }
  await Promise.all([
    writeJson(manifestPath, manifest),
    writeJson(deployPath, deployment),
    writeFile(
      configPath,
      config
        .replace(
          backendSetting,
          `boardBackend: ${JSON.stringify(app.backend)},`
        )
        .replace(
          'boardHosting: "vercel",',
          `boardHosting: ${JSON.stringify(app.hosting ?? "vercel")},`
        )
    ),
    appendFile(path.join(cwd, ".gitignore"), "\n.board/\n.eve/\n"),
    appendFile(
      path.join(cwd, ".env.example"),
      [
        "",
        "# Factory Board",
        "# Verified ChatJS account emails allowed into this Board.",
        "FACTORY_OWNER_EMAIL=",
        "FACTORY_MEMBER_EMAILS=",
        "# Separate service secrets (use openssl rand -hex 32 for each).",
        "FACTORY_BOARD_SECRET=",
        "FACTORY_WORKER_SECRET=",
        ...(app.hosting === "self-hosted"
          ? [
              "# Self-hosted requires a persistent Node host and Docker.",
              "# FACTORY_FILES_DIR=.board/files",
              "# FACTORY_OWN_REPO=",
              "# HOSTNAME_BIND=127.0.0.1",
              "# PORT=3000",
              "# Optional direct GitHub App for this Factory:",
              "# FACTORY_GITHUB_APP_ID=",
              "# FACTORY_GITHUB_INSTALLATION_ID=",
              "# FACTORY_GITHUB_PRIVATE_KEY=",
              "# FACTORY_GITHUB_WEBHOOK_SECRET=",
              "# FACTORY_GITHUB_APP_SLUG=",
              "# Optional direct Slack app:",
              "# FACTORY_SLACK_BOT_TOKEN=",
              "# FACTORY_SLACK_SIGNING_SECRET=",
            ]
          : []),
        "FACTORY_WORKER_PORT=3001",
        "# Optional override for a separate Board Postgres database.",
        "# FACTORY_BOARD_DATABASE_URL=",
        "# FACTORY_MODEL=",
        "# FACTORY_MODEL_CONTEXT_WINDOW_TOKENS=",
        `FACTORY_LOCAL_BOARD=${app.backend === "postgres" ? "0" : "1"}`,
        "",
      ].join("\n")
    ),
  ]);
};

export const configureBoardWorker = async (
  cwd: string,
  app: BoardAppSelection,
  items: readonly string[],
  registries: Readonly<Record<string, string>>,
  recipe?: AgentRecipe
): Promise<EveSources> => {
  const worker = path.join(cwd, boardWorkerPath);
  const { eve: runtime } = await readWorkerDependencies(cwd);
  const selectionFile = path.join(worker, ".chatjs-native-items.json");
  try {
    await runCommand(
      "bun",
      [
        "scripts/factory-agent.mts",
        ...(app.agent === undefined ? [] : [JSON.stringify(app.agent)]),
      ],
      cwd
    );
    const value: unknown = JSON.parse(await readFile(selectionFile, "utf-8"));
    if (!isStringArray(value)) {
      throw new TypeError("Expected a list of Board worker capabilities.");
    }
    const selected = value.map((id) => eveItemIdSchema.parse(id));
    const capabilities = [...new Set([...selected, ...items])];
    if (recipe?.board) {
      await Promise.all(
        recipe.board
          .filter((file) => file.path.startsWith(`${boardWorkerPath}/`))
          .map(async (file) => {
            await writeFile(path.join(cwd, file.path), file.content);
          })
      );
    }
    await runCommand("bun", ["install", "--frozen-lockfile"], worker);
    const sources = await installEveIntegrations(
      worker,
      capabilities,
      "bun",
      recipe ? (recipe.eve ?? []) : undefined,
      registries
    );
    if (!recipe && capabilities.length > 0) {
      const { eve: installedRuntime } = await readWorkerDependencies(cwd);
      if (installedRuntime !== runtime) {
        // An item may pin its tested Eve version. The Factory selects its runtime.
        await runCommand("bun", ["add", "--exact", `eve@${runtime}`], worker);
      }
    }
    return sources;
  } finally {
    await rm(selectionFile, { force: true });
  }
};
