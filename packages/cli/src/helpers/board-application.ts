import { resolveInfrastructure } from "../../../registry/infrastructure";
import type { HostingTarget } from "../../../registry/infrastructure";
import { applications } from "../../../registry/applications";
import { requireTemplateDir } from "./template-directory";
import { writeWebConfiguration } from "./web-assembly";
import { appendFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";

import { optionalDirectoryFiles } from "#cli/utils/installation-files";
import type { Assembly } from "./application-assembly";
import { runNativeShadcn } from "./initialize-shadcn";
import { parseJsonObject, requireJsonObject } from "./json-object";
import type { AgentRecipe } from "./agent-recipe";
import type { ReadonlyInput } from "./readonly-input";

type BoardAppSelection = z.infer<typeof applications.board.selection>;
const writeJson = async (file: string, value: unknown) => {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
};

export const renderBoardApplication = (
  app: ReadonlyInput<BoardAppSelection>,
  target: HostingTarget = "vercel"
): string => `interface ApplicationConfig {
  boardBackend: "managed" | "postgres";
  boardHosting: "vercel" | "self-hosted";
  dependencies: readonly ("database" | "board")[];
}

export const application: ApplicationConfig = {
  boardBackend: "${app.backend}",
  boardHosting: "${target}",
  dependencies: [${applications.board.dependencies.map((name) => JSON.stringify(name)).join(", ")}],
};
`;

const configureBoardApplication = async (
  cwd: string,
  app: ReadonlyInput<BoardAppSelection>,
  target: HostingTarget,
  recipe?: AgentRecipe,
  mirrorSlack = false,
  github = false
): Promise<void> => {
  if (!recipe) {
    await runNativeShadcn(cwd, ["add", "--yes", "--overwrite", "context-menu"]);
  }
  const manifestPath = path.join(cwd, "package.json");
  const deployPath = path.join(cwd, "vercel.json");
  const manifest = parseJsonObject(
    await readFile(manifestPath, "utf-8"),
    "Package manifest"
  );
  const scripts = requireJsonObject(manifest.scripts, "Scripts");
  scripts.dev = "node scripts/run-board.mts";
  if (target === "self-hosted") {
    scripts["board:build"] = "node scripts/run-board.mts --build";
    scripts.start = "node scripts/run-board.mts --production";
  }
  scripts["board:connect"] =
    "node --env-file-if-exists=.env.local scripts/board-connect.mts";
  scripts["board:seed"] = "node --env-file=.env.local scripts/seed-board.ts";

  const deployment = parseJsonObject(
    await readFile(deployPath, "utf-8"),
    "Vercel configuration"
  );
  if (app.backend === "postgres" && target !== "self-hosted") {
    deployment.functions = {
      "app/api/board-scheduler/route.ts": {
        experimentalTriggers: [
          {
            type: "queue/v2beta",
            topic: "board-events",
            retryAfterSeconds: 30,
          },
        ],
      },
    };
  }
  await Promise.all([
    writeJson(manifestPath, manifest),
    writeJson(deployPath, deployment),
    appendFile(path.join(cwd, ".gitignore"), "\n.board/\n.eve/\n"),
    appendFile(
      path.join(cwd, ".env.example"),
      [
        "",
        "# Board",
        "# Optional access to the original deployment Board. Leave blank for personal workspaces.",
        "BOARD_OWNER_EMAIL=",
        "BOARD_MEMBER_EMAILS=",
        "# Separate service secrets (use openssl rand -hex 32 for each).",
        "BOARD_SECRET=",
        "BOARD_WORKER_SECRET=",
        ...(target === "self-hosted"
          ? [
              "# Self-hosted requires a persistent Node host.",
              "# HOSTNAME_BIND=127.0.0.1",
              "# PORT=3000",
              ...(github
                ? [
                    "# GitHub sync",
                    "# BOARD_OWN_REPO=",
                    "# BOARD_GITHUB_APP_ID=",
                    "# BOARD_GITHUB_INSTALLATION_ID=",
                    "# BOARD_GITHUB_PRIVATE_KEY=",
                    "# BOARD_GITHUB_WEBHOOK_SECRET=",
                    "# BOARD_GITHUB_APP_SLUG=",
                  ]
                : []),
              ...(mirrorSlack
                ? [
                    "# Optional Slack app for the Board mirror:",
                    "# BOARD_SLACK_BOT_TOKEN=",
                    "# BOARD_SLACK_SIGNING_SECRET=",
                  ]
                : []),
            ]
          : []),
        "WORKER_PORT=3001",
        "# Optional override for a separate Board Postgres database.",
        "# BOARD_DATABASE_URL=",
        "# AGENT_MODEL=",
        "# AGENT_MODEL_CONTEXT_WINDOW_TOKENS=",
        `BOARD_LOCAL=${app.backend === "postgres" ? "0" : "1"}`,
        "",
      ].join("\n")
    ),
  ]);
};

const boardModules = (selected: readonly string[]) => {
  const files = new Set<string>();
  for (const item of applications.board.optional) {
    if (!selected.includes(item.id)) {
      continue;
    }
    if ("override" in item && selected.includes(item.override.id)) {
      files.add(item.override.file);
    }
    if ("files" in item) {
      for (const file of item.files) {
        files.add(file);
      }
    } else if (item.id.startsWith("skill/")) {
      files.add(`agent/${item.id.replace("skill/", "skills/")}`);
    }
  }
  return [...files];
};

const configureBoardDependencies = async (
  cwd: string,
  selected: readonly string[]
) => {
  const manifestPath = path.join(cwd, "package.json");
  const manifest = parseJsonObject(
    await readFile(manifestPath, "utf-8"),
    "Board manifest"
  );
  const optional = new Set<string>();
  const enabled = new Set<string>();
  for (const item of applications.board.optional) {
    if ("packages" in item) {
      for (const dependency of item.packages) {
        optional.add(dependency);
        if (selected.includes(item.id)) {
          enabled.add(dependency);
        }
      }
    }
  }
  for (const section of ["dependencies", "devDependencies"]) {
    const dependencies = requireJsonObject(manifest[section], section);
    manifest[section] = Object.fromEntries(
      Object.entries(dependencies).filter(
        ([name]) => !optional.has(name) || enabled.has(name)
      )
    );
  }
  await writeJson(manifestPath, manifest);
};

const renderBoardSync = (
  selected: readonly string[],
  files: readonly string[]
) => {
  const repository = files.includes("lib/board/github-access.ts");
  const providers = applications.board.optional.flatMap((item) =>
    "syncProvider" in item && selected.includes(item.id)
      ? [item.syncProvider]
      : []
  );
  const access = repository
    ? 'export { verifyGitHubWriter } from "./github-access.ts";'
    : "export const verifyGitHubWriter = async (_root: unknown, _sender: unknown) => false;";
  if (!providers.length) {
    return `${access}\nexport const sync = {};\n`;
  }
  const lines = [
    'import { isLocalBoardServer, selfHostedBoard } from "../local-board.ts";',
    ...providers.map((name) => `import { ${name}Sync } from "./${name}.ts";`),
  ];
  if (repository) {
    lines.push(
      "",
      providers.includes("slack")
        ? 'export { slackMirror } from "./slack.ts";'
        : "export const slackMirror = null;"
    );
  }
  return [
    ...lines,
    access,
    "",
    'const hostedMode = isLocalBoardServer() ? "preview" : "managed";',
    'const mode = selfHostedBoard ? "self-hosted" : hostedMode;',
    "export const sync = {",
    ...providers.map((name) => `  ...${name}Sync(mode),`),
    "};",
    "",
  ].join("\n");
};

const prepareBoardWorker = async (
  cwd: string,
  selected: readonly string[],
  recipe?: AgentRecipe
) => {
  if (!recipe) {
    await configureBoardDependencies(cwd, selected);
  }
  const files = boardModules(selected);
  await writeFile(
    path.join(cwd, "lib/board/sync.ts"),
    renderBoardSync(selected, files)
  );
  if (!files.length) {
    return;
  }
  const overlay = requireTemplateDir("board-integrations");
  await Promise.all(
    files.map(async (file) => {
      const target = path.join(cwd, file);
      await mkdir(path.dirname(target), { recursive: true });
      await cp(path.join(overlay, file), target, { recursive: true });
    })
  );
};

export const assembly: Assembly<"board"> = {
  artifacts: {
    async paths(cwd) {
      return await optionalDirectoryFiles(cwd, "lib/db/migrations");
    },
    validate(paths) {
      for (const file of paths) {
        if (
          !/^lib\/db\/migrations\/(?:[a-zA-Z0-9_-]+\.sql|meta\/[a-zA-Z0-9_-]+\.json)$/u.test(
            file
          )
        ) {
          throw new Error(`Invalid Board artifact path: ${file}`);
        }
      }
      if (![...paths].some((file) => file.endsWith(".sql"))) {
        throw new Error("Recipe is missing the Board migration.");
      }
    },
  },
  web: {
    product: "board",
    migrations: (artifacts) => artifacts,
    async configure(input) {
      const { cwd, selection, defaultModel, recipe } = input;
      if (selection.app?.kind !== "board") {
        throw new Error("Missing Board backend selection.");
      }
      const { target } = resolveInfrastructure(selection);
      await writeWebConfiguration(
        input,
        applications.board,
        renderBoardApplication(selection.app, target),
        defaultModel
      );
      await configureBoardApplication(
        cwd,
        selection.app,
        target,
        recipe,
        selection.eve?.includes("integration/board-slack"),
        selection.eve?.includes("integration/board-github")
      );
    },
  },
  async prepareWorker({ cwd, recipe }, selected) {
    await prepareBoardWorker(cwd, selected, recipe);
  },
};
