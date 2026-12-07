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

export const boardWorkerPath = "integrations/factory";
export const boardWorkerFiles = [
  `${boardWorkerPath}/package.json`,
  `${boardWorkerPath}/bun.lock`,
] as const;

const writeJson = async (file: string, value: unknown) => {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
};

export const configureBoardApplication = async (
  cwd: string,
  app: ReadonlyInput<BoardAppSelection>,
  replay: boolean
): Promise<void> => {
  await scaffoldBoardTemplate(cwd);
  if (!replay) {
    await runNativeShadcn(cwd, ["add", "--yes", "--overwrite", "context-menu"]);
  }
  const manifestPath = path.join(cwd, "package.json");
  const deployPath = path.join(cwd, "vercel.json");
  const manifest = parseJsonObject(
    await readFile(manifestPath, "utf-8"),
    "Package manifest"
  );
  const workerManifest = parseJsonObject(
    await readFile(path.join(cwd, boardWorkerFiles[0]), "utf-8"),
    "Board worker package manifest"
  );
  const dependencies = requireJsonObject(manifest.dependencies, "Dependencies");
  const boardVersion = z
    .string()
    .parse(
      requireJsonObject(
        workerManifest.dependencies,
        "Board worker dependencies"
      )["@vercel/board"]
    );
  dependencies["@vercel/board"] = boardVersion;
  const scripts = requireJsonObject(manifest.scripts, "Scripts");
  scripts.dev = "node scripts/dev-factory.mts";
  scripts["db:migrate"] = "tsx scripts/migrate-board.ts";
  scripts["eve:build"] = "bun --cwd integrations/factory run eve build";
  scripts["eve:start"] =
    "bun --cwd integrations/factory run eve start --host 127.0.0.1";
  scripts.build = "tsx scripts/migrate-board.ts --deployment && next build";
  scripts.setup =
    "tsx scripts/eve-setup.ts --validate && tsx scripts/migrate-board.ts && tsx scripts/eve-setup.ts";
  scripts.prod =
    "bun run setup && bun run eve:build && next build && next start";
  Reflect.deleteProperty(scripts, "cleanup");
  scripts["factory:seed"] =
    "node --env-file=.env.local scripts/seed-factory-board.ts";

  const deployment = parseJsonObject(
    await readFile(deployPath, "utf-8"),
    "Vercel configuration"
  );
  Reflect.deleteProperty(deployment, "crons");
  if (app.backend === "postgres") {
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
    writeJson(path.join(cwd, "chatjs/application.json"), { kind: "board" }),
    writeFile(
      path.join(cwd, "application.config.ts"),
      `export const application = {
  interfaces: { chat: false, board: true },
  boardBackend: ${JSON.stringify(app.backend)},
  workers: { factory: "./integrations/factory" },
} satisfies {
  interfaces: { chat: boolean; board: boolean };
  boardBackend: "managed" | "postgres";
  workers: { factory?: string };
};\n`
    ),
    appendFile(path.join(cwd, ".gitignore"), "\n.board/\n.eve/\n"),
    appendFile(
      path.join(cwd, ".env.example"),
      [
        "",
        "# Factory Board",
        "# Generate a separate secret for the local worker.",
        "FACTORY_BOARD_SECRET=",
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
    return await installEveIntegrations(
      worker,
      capabilities,
      "bun",
      recipe ? (recipe.eve ?? []) : undefined,
      registries
    );
  } finally {
    await rm(selectionFile, { force: true });
  }
};
