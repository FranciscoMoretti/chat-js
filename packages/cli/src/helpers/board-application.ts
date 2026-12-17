import { resolveInfrastructure } from "../../../registry/infrastructure";
import type { HostingTarget } from "../../../registry/infrastructure";
import { applications } from "../../../registry/applications";
import { requireTemplateDir } from "./template-directory";
import { writeDisabledTools } from "./agent-configuration";
import { appendFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import type { AgentConfiguration } from "../../../registry/agent-configuration";
import { optionalDirectoryFiles } from "#cli/utils/installation-files";
import type { Assembly } from "./application-assembly";
import { runNativeShadcn } from "./initialize-shadcn";
import { parseJsonObject, requireJsonObject } from "./json-object";
import type { AgentRecipe } from "./agent-recipe";
import type { ReadonlyInput } from "./readonly-input";

type BoardAppSelection = z.infer<typeof applications.board.selection>;
const boardWorkerPath = applications.board.workerRoot;

const boardWorkerFiles = [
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

const renderBoardAgentOptions = (
  agent: ReadonlyInput<AgentConfiguration> | undefined,
  chatModel: string
): string => {
  const options = {
    model: agent?.model ?? chatModel,
    reasoning: agent?.reasoning ?? "provider-default",
    limits: agent?.limits ?? {},
    compaction: agent?.compaction,
    defaultTools: agent?.defaultTools ?? true,
  };
  return `export const agentOptions = ${JSON.stringify(options, null, 2)} as const;\n`;
};

export const renderBoardApplication = (
  app: ReadonlyInput<BoardAppSelection>,
  directSlack: boolean,
  target: HostingTarget = "vercel"
): string => `type ApplicationConfig = {
  slackDelivery: "board" | "eve";
  boardBackend: "managed" | "postgres";
  boardHosting: "vercel" | "self-hosted";
  dependencies: readonly ("database" | "board")[];
};

export const application: ApplicationConfig = {
  slackDelivery: "${directSlack ? "eve" : "board"}",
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
  directSlack = false,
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
  if (target === "self-hosted") {
    scripts["factory:build"] = "node scripts/dev-factory.mts --build";
    scripts.start = "node scripts/dev-factory.mts --production";
  }
  scripts["factory:seed"] =
    "node --env-file=.env.local scripts/seed-factory-board.ts";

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
    appendFile(path.join(cwd, ".gitignore"), "\n.board/\n.eve/\n"),
    appendFile(
      path.join(cwd, ".env.example"),
      [
        "",
        "# Board",
        "# Verified ChatJS account emails allowed into this Board.",
        "FACTORY_OWNER_EMAIL=",
        "FACTORY_MEMBER_EMAILS=",
        "# Separate service secrets (use openssl rand -hex 32 for each).",
        "FACTORY_BOARD_SECRET=",
        "FACTORY_WORKER_SECRET=",
        ...(target === "self-hosted"
          ? [
              "# Self-hosted requires a persistent Node host.",
              "# HOSTNAME_BIND=127.0.0.1",
              "# PORT=3000",
              ...(github
                ? [
                    "# GitHub sync",
                    "# FACTORY_OWN_REPO=",
                    "# FACTORY_GITHUB_APP_ID=",
                    "# FACTORY_GITHUB_INSTALLATION_ID=",
                    "# FACTORY_GITHUB_PRIVATE_KEY=",
                    "# FACTORY_GITHUB_WEBHOOK_SECRET=",
                    "# FACTORY_GITHUB_APP_SLUG=",
                  ]
                : []),
              ...(directSlack
                ? []
                : [
                    "# Optional Slack app for the Board mirror:",
                    "# FACTORY_SLACK_BOT_TOKEN=",
                    "# FACTORY_SLACK_SIGNING_SECRET=",
                  ]),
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

const boardModules = (selected: readonly string[]) => {
  const files = new Set<string>();
  for (const item of applications.board.optional) {
    if (!selected.includes(item.id)) {
      continue;
    }
    if ("files" in item) {
      for (const file of item.files) {
        files.add(file);
      }
    } else if (item.id.startsWith("skill/")) {
      files.add(
        `${boardWorkerPath}/agent/${item.id.replace("skill/", "skills/")}`
      );
    }
  }
  if (
    selected.includes("integration/board-repository") &&
    selected.includes("tool/bash")
  ) {
    files.add(`${boardWorkerPath}/agent/tools/bash.ts`);
  }
  return [...files];
};

const configureWorkerDependencies = async (
  worker: string,
  selected: readonly string[]
) => {
  const manifestPath = path.join(worker, "package.json");
  const manifest = parseJsonObject(
    await readFile(manifestPath, "utf-8"),
    "Worker manifest"
  );
  const deps = requireJsonObject(manifest.dependencies, "Worker dependencies");
  const optional = new Set<string>();
  const enabled = new Set<string>();
  for (const item of applications.board.optional) {
    if ("workerDependencies" in item) {
      for (const dependency of item.workerDependencies) {
        optional.add(dependency);
        if (selected.includes(item.id)) {
          enabled.add(dependency);
        }
      }
    }
  }
  manifest.dependencies = Object.fromEntries(
    Object.entries(deps).filter(
      ([key]) => !optional.has(key) || enabled.has(key)
    )
  );
  if (!selected.includes("integration/board-repository")) {
    delete requireJsonObject(
      manifest.devDependencies,
      "Worker dev dependencies"
    )["just-bash"];
  }
  await writeJson(manifestPath, manifest);
};

const prepareBoardWorker = async (
  cwd: string,
  selected: readonly string[],
  reportTools: readonly string[],
  agent: ReadonlyInput<AgentConfiguration> | undefined,
  recipe?: AgentRecipe
) => {
  const worker = path.join(cwd, boardWorkerPath);
  if (recipe?.artifacts) {
    await Promise.all(
      recipe.artifacts
        .filter((file) => file.path.startsWith(`${boardWorkerPath}/`))
        .map(async (file) => {
          await writeFile(path.join(cwd, file.path), file.content);
        })
    );
  }
  await writeDisabledTools(worker, agent?.disabledDefaultTools);
  if (!recipe) {
    await configureWorkerDependencies(worker, selected);
  }
  const providers = [
    ...applications.board.optional.flatMap((item) =>
      "syncProvider" in item && selected.includes(item.id)
        ? [item.syncProvider]
        : []
    ),
    "slack",
  ];
  await writeFile(
    path.join(worker, "lib/board/sync.ts"),
    [
      ...providers.map((name) => `import { ${name}Sync } from "./${name}.ts";`),
      "",
      'export const boardSync = (mode: "managed" | "preview" | "self-hosted") => ({',
      ...providers.map((name) => `  ...${name}Sync(mode),`),
      "});",
      "",
    ].join("\n")
  );
  const files = boardModules(selected);
  if (reportTools.length) {
    files.push(
      `${boardWorkerPath}/agent/lib/report-hook.ts`,
      `${boardWorkerPath}/agent/lib/report.ts`
    );
    const hooks = path.join(worker, "agent", "hooks");
    await mkdir(hooks, { recursive: true });
    await writeFile(
      path.join(hooks, "reports.ts"),
      `import { reportHook } from "../lib/report-hook";\nexport default reportHook(${JSON.stringify(reportTools)});\n`
    );
  }
  if (!files.length) {
    return;
  }
  const overlay = requireTemplateDir("factory");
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
      return [
        ...boardWorkerFiles,
        ...(await optionalDirectoryFiles(cwd, "lib/db/migrations")),
      ];
    },
    validate(paths) {
      for (const file of paths) {
        if (
          !boardWorkerFiles.some((workerFile) => file === workerFile) &&
          !/^lib\/db\/migrations\/(?:[a-zA-Z0-9_-]+\.sql|meta\/[a-zA-Z0-9_-]+\.json)$/u.test(
            file
          )
        ) {
          throw new Error(`Invalid Board artifact path: ${file}`);
        }
      }
      if (
        !boardWorkerFiles.every((workerFile) => paths.has(workerFile)) ||
        ![...paths].some((file) => file.endsWith(".sql"))
      ) {
        throw new Error(
          "Recipe is missing the Factory worker lock or Board migration."
        );
      }
    },
  },
  web: {
    product: "board",
    migrations: (artifacts) =>
      artifacts.filter((file) => file.path.startsWith("lib/db/migrations/")),
    async configure({ cwd, selection, app, agent, defaultModel, recipe }) {
      if (selection.app?.kind !== "board") {
        throw new Error("Missing Board backend selection.");
      }
      const direct = selection.channels?.includes("slack") ?? false;
      const { target } = resolveInfrastructure(selection);
      await writeFile(
        path.join(cwd, "app.config.ts"),
        `${app}\n${renderBoardApplication(selection.app, direct, target)}\n`
      );
      const options = renderBoardAgentOptions(selection.agent, defaultModel);
      await writeFile(
        path.join(cwd, "agent.config.ts"),
        `${agent}\n${options}`
      );
      await configureBoardApplication(
        cwd,
        selection.app,
        target,
        recipe,
        direct,
        selection.eve?.includes("integration/board-github")
      );
    },
  },
  async prepareWorker({ cwd, recipe, selection }, selected, reportTools) {
    await prepareBoardWorker(
      cwd,
      selected,
      reportTools,
      selection.agent,
      recipe
    );
  },
};
