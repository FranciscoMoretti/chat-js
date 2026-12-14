import { boardReportTools } from "../../../registry/report-capabilities";
import { resolveInfrastructure } from "../../../registry/infrastructure";
import type { HostingTarget } from "../../../registry/infrastructure";
import { applications } from "../../../registry/applications";
import { findTemplateDir } from "./template-directory";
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
  directSlack = false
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
        "# Factory Board",
        "# Verified ChatJS account emails allowed into this Board.",
        "FACTORY_OWNER_EMAIL=",
        "FACTORY_MEMBER_EMAILS=",
        "# Separate service secrets (use openssl rand -hex 32 for each).",
        "FACTORY_BOARD_SECRET=",
        "FACTORY_WORKER_SECRET=",
        ...(target === "self-hosted"
          ? [
              "# Self-hosted requires a persistent Node host and Docker.",
              "# FACTORY_OWN_REPO=",
              "# HOSTNAME_BIND=127.0.0.1",
              "# PORT=3000",
              "# Optional direct GitHub App for this Factory:",
              "# FACTORY_GITHUB_APP_ID=",
              "# FACTORY_GITHUB_INSTALLATION_ID=",
              "# FACTORY_GITHUB_PRIVATE_KEY=",
              "# FACTORY_GITHUB_WEBHOOK_SECRET=",
              "# FACTORY_GITHUB_APP_SLUG=",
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
  const files: Record<string, string[]> = {
    "integration/board-repository": [
      "sandbox.ts",
      "lib/git",
      "lib/credentials.ts",
      "lib/tokens.ts",
      "lib/policy.ts",
      "hooks/credentials.ts",
      "tools/setup_steps.ts",
      "tools/github_issue.ts",
      "tools/read_fixture_policy.ts",
      ...(selected.includes("tool/bash") ? ["tools/bash.ts"] : []),
    ],
    "instructions/board-workflow": [
      "instructions/factory.ts",
      "lib/instructions.ts",
    ],
    "tool/narrate": ["tools/narrate.ts"],
    "instrumentation/otel": ["instrumentation/otel.ts"],
    "extension/agent-browser": ["extensions/browser.ts"],
  };
  return applications.board.optional.flatMap(({ id }) => {
    if (!selected.includes(id)) {
      return [];
    }
    return id.startsWith("skill/")
      ? [id.replace("skill/", "skills/")]
      : files[id];
  });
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
  if (!selected.includes("integration/board-repository")) {
    if (!selected.includes("extension/agent-browser")) {
      delete deps["@agent-browser/eve"];
    }
    delete deps["@vercel/sandbox"];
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
  const files = boardModules(selected);
  const reportTools = boardReportTools(selected);
  if (reportTools.length) {
    files.push("lib/report-hook.ts", "lib/report.ts");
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
  const overlay = findTemplateDir("factory");
  if (overlay === null) {
    throw new Error("Board integration files are missing.");
  }
  await Promise.all(
    files.map(async (file) => {
      const target = path.join(worker, "agent", file);
      await mkdir(path.dirname(target), { recursive: true });
      await cp(path.join(overlay, file), target, { recursive: true });
    })
  );
};

const boardRegistrations = new Set([
  "installed",
  "installed-plugin-config",
  "installed-auth",
  "installed-auth-ui",
  "installed-layout",
  "installed-sign-out",
  "installed-navigation",
]);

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
    registrations: (shared, plugins) => [
      ...shared.filter(([name]) => boardRegistrations.has(name)),
      [
        "installed-board-search",
        plugins.includes("board-search")
          ? '"use client";\nexport { BoardSearch as installedBoardSearch } from "@/chatjs/plugins/board-search/board-search";'
          : "export const installedBoardSearch = undefined;",
      ],
    ],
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
        direct
      );
    },
  },
  async prepareWorker({ cwd, recipe, selection }, selected) {
    await prepareBoardWorker(cwd, selected, selection.agent, recipe);
  },
};
