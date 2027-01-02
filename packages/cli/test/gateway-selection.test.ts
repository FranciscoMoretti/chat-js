import { verifyStarterSource } from "./installation-parity";
import type { z } from "zod";
import type { installationSelectionSchema } from "../../registry/installation";
import { applicationExportProbe } from "../../registry/test/application-exports";
import { testBoardPluginSelections } from "./board/plugin-selection";
import {
  verifyDesktopLifecycle,
  reinstallBoardPlugins,
} from "./board/plugin-lifecycle";
import { verifyBoardExtensions } from "./board-extensions";
import { verifyFileViewers } from "./file-viewers";
import { testFullInstallation } from "./full-installation";
import { rejects } from "node:assert/strict";
import { parsePackageJson } from "../src/helpers/package-manifest";
import { requireJsonObject } from "../src/helpers/json-object";
import { afterAll, beforeAll, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";

import { builtInGateways } from "../../registry/src/gateways/catalog";
import { factoryProject } from "../../registry/project-templates";
import boardPackage from "../../../apps/board/package.json";
import cliPackage from "../package.json";
import { GATEWAYS } from "../src/types";
import { externalGatewayFixture } from "./external-gateway";
import { cleanupGatewayFixture } from "./gateway-cleanup";
import {
  nativeToolFixture,
  verifyNativeToolRuntime,
} from "./native-tool-fixture";
import { run } from "./run-command";
import { testChatPluginSelections } from "./chat-plugin-selection";
import { testPortableAgent } from "./portable-agent";
import { testConnectedAgent } from "./connected-agent";
import { testExternalPlugin } from "./external-plugin";

const originalRegistryUrl = process.env.CHATJS_REGISTRY_URL;
const root = await mkdtemp(
  nodePath.join(tmpdir(), "chatjs-gateway-integration-")
);
const cliDirectory = nodePath.join(import.meta.dir, "..");
const cliEntry = nodePath.join(root, "cli/node_modules/chat-js/dist/index.js");

const checkStarterCommands = async (
  cwd: string,
  app: "board" | "chat" | "none"
) => {
  await verifyStarterSource(cwd, app !== "none");
  await run(
    cwd,
    ["node", "node_modules/eve/bin/eve.js", "info", "--json"],
    undefined,
    {
      ...process.env,
      DATABASE_URL: "",
      DATABASE_MIGRATION_URL: "",
      WORKFLOW_POSTGRES_URL: "",
      EVE_GATEWAY_SECRET: "",
      AUTH_SECRET: "",
      PLAYWRIGHT: "",
      PLAYWRIGHT_TEST_BASE_URL: "",
      CI_PLAYWRIGHT: "",
    }
  );
  await run(cwd, ["node", cliEntry, "setup", "--json"]);
};

const expectBoardVersions = async (directory: string) => {
  const manifest = parsePackageJson(
    await Bun.file(nodePath.join(directory, "package.json")).text()
  );
  expect(manifest.dependencies).toMatchObject({
    "@vercel/board": boardPackage.dependencies["@vercel/board"],
    eve: boardPackage.dependencies.eve,
  });
};

const removeFixtureFiles = async (): Promise<void> => {
  if (process.env.CHATJS_KEEP_GATEWAY_FIXTURE === "1") {
    process.stderr.write(`Preserved gateway fixture: ${root}\n`);
    return;
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const cleanupTimeout = Promise.withResolvers<never>();
  try {
    timeout = setTimeout(() => {
      cleanupTimeout.reject(new Error("Gateway test cleanup timed out"));
    }, 180_000);
    await Promise.race([
      rm(root, { force: true, recursive: true }),
      cleanupTimeout.promise,
    ]);
  } finally {
    clearTimeout(timeout);
  }
};

const external = externalGatewayFixture();
let registryAvailable = true;
const registryServer = Bun.serve({
  async fetch(
    request: Readonly<Pick<Request, "url" | "json">> & {
      readonly headers: Readonly<Pick<Headers, "get">>;
    }
  ): Promise<Response> {
    if (!registryAvailable) {
      return new Response(null, { status: 503 });
    }
    const path = new URL(request.url).pathname;
    if (path === "/paid-counter.json") {
      return Response.json(nativeToolFixture);
    }
    if (path === "/external-storage.json") {
      return Response.json({
        dependencies: ["files-sdk@2.5.0"],
        files: [
          {
            content: `import { memory } from "files-sdk/memory";
export function createStorageAdapter(options: {bucket: string}) {
  if (!options.bucket) throw new Error("Missing bucket");
  return memory();
}`,
            path: "provider.ts",
            target: "~/chatjs/providers/storage.ts",
            type: "registry:file",
          },
        ],
        meta: {
          chatjs: {
            configKeys: ["bucket"],
            contractVersion: 1,
            envRequirements: [{ options: [["ACME_STORAGE_TOKEN"]] }],
            id: "acme-bucket",
            kind: "storage",
          },
        },
        name: "acme-bucket",
        type: "registry:item",
      });
    }
    if (path === "/external-video.json") {
      const definition = {
        contractVersion: 1,
        envRequirements: [{ options: [["ACME_VIDEO_KEY"]] }],
        id: "acme-video",
        kind: "tool",
        slot: "generateVideo",
        tools: [{ toolExport: "animate" }],
      };
      return Response.json({
        dependencies: ["ai", "zod"],
        files: [
          {
            content:
              'import { defineTool } from "eve/tools"; import { z } from "zod"; export const animate = defineTool({description: "External fixture", inputSchema: z.object({ subject: z.string() }), execute: async ({subject}) => ({ asset: subject }) });',
            path: "tool.ts",
            target: "~/chatjs/tools/acme-video/tool.ts",
            type: "registry:file",
          },
          {
            content: JSON.stringify(definition),
            path: "chatjs.json",
            target: "~/chatjs/tools/acme-video/chatjs.json",
            type: "registry:file",
          },
        ],
        meta: { chatjs: definition },
        name: "acme-video",
        type: "registry:item",
      });
    }
    if (path === "/external-image.json") {
      const definition = {
        contractVersion: 1,
        envRequirements: [{ options: [["ACME_IMAGE_KEY"]] }],
        id: "acme-image",
        kind: "tool",
        slot: "generateImage",
        tools: [{ toolExport: "paint" }],
      };
      return Response.json({
        dependencies: ["ai", "zod"],
        files: [
          {
            content:
              'import { defineTool } from "eve/tools"; import { z } from "zod"; export const paint = defineTool({description: "External fixture", inputSchema: z.object({ subject: z.string() }), execute: async ({subject}) => ({ asset: subject }) });',
            path: "tool.ts",
            target: "~/chatjs/tools/acme-image/tool.ts",
            type: "registry:file",
          },
          {
            content: JSON.stringify(definition),
            path: "chatjs.json",
            target: "~/chatjs/tools/acme-image/chatjs.json",
            type: "registry:file",
          },
        ],
        meta: { chatjs: definition },
        name: "acme-image",
        type: "registry:item",
      });
    }
    if (path === "/gateway.json") {
      return Response.json({
        ...external.root,
        registryDependencies: [
          `http://127.0.0.1:${registryServer.port}/adapter.json`,
        ],
      });
    }
    if (path === "/adapter.json") {
      return Response.json(external.adapter);
    }
    if (path === "/v1/chat/completions") {
      if (request.headers.get("authorization") !== "Bearer fixture-key") {
        return new Response("Unauthorized", { status: 401 });
      }
      const body = requireJsonObject(
        await request.json(),
        "chat completion request"
      );
      if (body.model !== "gpt-5-mini") {
        return new Response("Wrong model", { status: 400 });
      }
      return Response.json({
        choices: [
          {
            finish_reason: "stop",
            index: 0,
            message: { content: "External gateway works.", role: "assistant" },
          },
        ],
        created: 1,
        id: "fixture-response",
        model: body.model,
        object: "chat.completion",
        usage: { completion_tokens: 1, prompt_tokens: 1, total_tokens: 2 },
      });
    }
    if (/^\/(?:radix\/|ui-sdk\/|eve\/)?[a-z0-9-]+\.json$/u.test(path)) {
      const file = Bun.file(
        nodePath.join(cliDirectory, "../registry/dist/r", path.slice(1))
      );
      if (await file.exists()) {
        return new Response(file);
      }
    }
    return new Response("Not found", { status: 404 });
  },
  hostname: "127.0.0.1",
  port: 0,
});

beforeAll(async () => {
  await run(nodePath.join(cliDirectory, "../registry"), [
    "bun",
    "run",
    "build",
  ]);
  const output = nodePath.join(cliDirectory, "../registry/dist/r");
  const registryFiles = new Bun.Glob("**/*");
  const outputNames = [
    ...registryFiles.scanSync({ cwd: output, onlyFiles: true }),
  ];
  const names = outputNames.toSorted();
  const first = await Promise.all(
    names.map(
      async (name) => await readFile(nodePath.join(output, name), "utf-8")
    )
  );
  await run(nodePath.join(cliDirectory, "../registry"), [
    "bun",
    "run",
    "build",
  ]);
  const rebuiltOutputNames = [
    ...registryFiles.scanSync({ cwd: output, onlyFiles: true }),
  ];
  expect(rebuiltOutputNames.toSorted()).toEqual(names);
  expect(
    await Promise.all(
      names.map(
        async (name) => await readFile(nodePath.join(output, name), "utf-8")
      )
    )
  ).toEqual(first);
  await run(cliDirectory, ["bun", "run", "build"]);
  await run(cliDirectory, ["bun", "pm", "pack", "--destination", root]);
  await mkdir(nodePath.join(root, "cli"));
  await writeFile(
    nodePath.join(root, "cli/package.json"),
    JSON.stringify({
      dependencies: {
        "chat-js": `file:${nodePath.join(root, `chat-js-${cliPackage.version}.tgz`)}`,
      },
      private: true,
    })
  );
  await run(nodePath.join(root, "cli"), ["bun", "install"]);
  process.env.CHATJS_REGISTRY_URL = `http://127.0.0.1:${registryServer.port}/{name}.json`;
});

afterAll(async () => {
  await cleanupGatewayFixture({
    environment: process.env,
    originalRegistryUrl,
    removeFiles: removeFixtureFiles,
    server: registryServer,
  });
});

const workerFile = (directory: string, file: string) =>
  Bun.file(nodePath.join(directory, "agent", file));

it("creates a Board with only the Slack mirror and no direct channel", async () => {
  const directory = "board-slack-mirror";
  const cwd = nodePath.join(root, directory);
  await run(root, [
    "node",
    cliEntry,
    "create",
    directory,
    "--yes",
    "--installation",
    JSON.stringify({
      app: { kind: "board", backend: "postgres" },
      hosting: { target: "self-hosted" },
      storage: { source: "fs" },
      agent: { defaultTools: false },
      gateway: "openai-compatible",
      plugins: [],
      eve: ["integration/board-slack"],
    }),
    "--",
    "--base",
    "ui-sdk",
  ]);
  const file = (filename: string) => Bun.file(nodePath.join(cwd, filename));
  const manifest = parsePackageJson(await file("package.json").text());
  expect(manifest.dependencies?.["@chat-adapter/slack"]).toBeTruthy();
  expect(manifest.dependencies?.["@chat-adapter/github"]).toBeUndefined();
  expect(await workerFile(cwd, "channels/slack.ts").exists()).toBe(false);
  expect(await file("lib/fixture-slack.ts").exists()).toBe(false);
  expect(await file("hosting/sync.ts").exists()).toBe(true);
  const adapter = await file("lib/board/slack.ts").text();
  expect(adapter).not.toContain("sparka");
  const sync = await file("lib/board/sync.ts").text();
  expect(sync).toContain("slackSync");
  expect(await file("chatjs/generated/installed-app-ui.ts").text()).toContain(
    "@/chatjs/plugins/slack-delivery/board.slots"
  );
  expect(
    await file("chatjs/plugins/slack-delivery/board.slots.tsx").exists()
  ).toBe(true);
  expect(await file("app/api/workspace/slack-delivery/route.ts").exists()).toBe(
    true
  );
  expect(sync).not.toContain("githubSync");
  expect(
    requireJsonObject(await file("package.json").json(), "project").chatjs
  ).toEqual({ app: "board", backend: "postgres", hosting: "self-hosted" });
  // A replay recipe is disposable. Command targeting must still use Board.
  await rm(nodePath.join(cwd, "chatjs/agent-recipe.json"));
  await run(cwd, ["node", cliEntry, "sync", "--check"]);
  const env = await file(".env.example").text();
  expect(env).toContain("BOARD_SLACK_BOT_TOKEN");
  expect(env).not.toMatch(/^SLACK_BOT_TOKEN=/mu);
  await run(cwd, ["bun", "run", "test:types"]);
});

type BoardInput = z.input<typeof installationSelectionSchema>;

const boardRegistration = "chatjs/generated/installed-app-ui.ts";
const chatSearch = "chatjs/plugins/search/database/tables.ts";
const uploadRoot = "chatjs/plugins/attachment-uploads";
const picker = `${uploadRoot}/use-attachment-picker.ts`;

const createBoard = async (directory: string, app: BoardInput) => {
  await run(root, [
    "node",
    cliEntry,
    "create",
    directory,
    "--yes",
    "--installation",
    JSON.stringify(app),
    "--",
    "--base",
    "ui-sdk",
  ]);
};

const createMinimalBoard = async (name: string) => {
  await createBoard(name, {
    app: { kind: "board", backend: "managed" },
    hosting: { target: "vercel" },
    storage: { source: "memory" },
    gateway: "openai-compatible",
    agent: { reasoning: "low", defaultTools: false },
    channels: [],
    eve: [],
    plugins: [],
  });
  return nodePath.join(root, name);
};

it("Chat preserves the EVE research worker across report plugin removal and reinstall", async () => {
  const directory = "native-research-chat";
  const cwd = nodePath.join(root, directory);
  const original = process.env.CHATJS_EVE_REGISTRY_URL;
  process.env.CHATJS_EVE_REGISTRY_URL = `http://127.0.0.1:${registryServer.port}/eve/{name}.json`;
  try {
    await run(root, [
      "node",
      cliEntry,
      "create",
      directory,
      "--yes",
      "--installation",
      JSON.stringify({
        gateway: "vercel",
        plugins: ["research-reports"],
        tools: [],
        eve: ["@chatjs/deep-research"],
        agent: { defaultTools: false },
        hosting: { target: "self-hosted" },
        storage: { source: "fs" },
      }),
    ]);
  } finally {
    if (original === undefined) {
      delete process.env.CHATJS_EVE_REGISTRY_URL;
    } else {
      process.env.CHATJS_EVE_REGISTRY_URL = original;
    }
  }
  const file = (name: string) => Bun.file(nodePath.join(cwd, name));
  // npm and pnpm projects have no Bun replay recipe. The installation
  // receipt must carry native provenance through removal and reinstallation.
  await rm(nodePath.join(cwd, "chatjs/agent-recipe.json"), { force: true });
  await run(cwd, ["node", cliEntry, "sync", "--check"]);
  const worker = file("agent/tools/deepResearch.ts");
  const snapshot = await worker.text();
  expect(snapshot).not.toContain("publishResearchReport");
  expect(await file("chatjs/tools/deep-research/chatjs.json").exists()).toBe(
    false
  );
  expect(await file("agent/hooks/reports.ts").exists()).toBe(true);
  await run(cwd, ["node", cliEntry, "remove", "research-reports", "--yes"]);
  expect(await file("agent/hooks/reports.ts").exists()).toBe(false);
  expect(
    await file("chatjs/generated/installed-tool-ui.ts").text()
  ).not.toContain("deepResearch");
  expect(await worker.text()).toBe(snapshot);
  await run(cwd, ["node", cliEntry, "sync", "--check"]);
  await run(cwd, ["node", cliEntry, "add", "research-reports", "--yes"]);
  expect(await file("agent/hooks/reports.ts").exists()).toBe(true);
  expect(await worker.text()).toBe(snapshot);
  await run(cwd, ["bun", "run", "test:types"]);
}, 240_000);

it("creates a Board with Search and viewers and replays the worker and migration", async () => {
  const selection = {
    app: {
      kind: "board",
      backend: "postgres",
    },
    hosting: { target: "self-hosted" },
    agent: { reasoning: "low", defaultTools: false },
    eve: [...factoryProject.eve, "@chatjs/deep-research"],
    channels: ["slack"],
    gateway: "openai-compatible",
    storage: { source: "fs" },
    plugins: ["search", "image-viewer", "video-viewer", "research-reports"],
  } satisfies BoardInput;
  const name = "board-installed";
  const replayName = "board-replayed";
  const cwd = nodePath.join(root, name);
  const originalEveRegistryUrl = process.env.CHATJS_EVE_REGISTRY_URL;
  process.env.CHATJS_EVE_REGISTRY_URL = `http://127.0.0.1:${registryServer.port}/eve/{name}.json`;
  try {
    await createBoard(name, selection);
  } finally {
    if (originalEveRegistryUrl === undefined) {
      delete process.env.CHATJS_EVE_REGISTRY_URL;
    } else {
      process.env.CHATJS_EVE_REGISTRY_URL = originalEveRegistryUrl;
    }
  }
  const recipePath = "chatjs/agent-recipe.json";
  const { parseAgentRecipe } = await import("../src/helpers/agent-recipe");
  const recipe = parseAgentRecipe(
    await Bun.file(nodePath.join(cwd, recipePath)).json()
  );
  const workerTool = "agent/tools/deepResearch.ts";
  expect(await Bun.file(nodePath.join(cwd, "agent/agent.ts")).exists()).toBe(
    true
  );
  expect(await Bun.file(nodePath.join(cwd, workerTool)).exists()).toBe(true);
  expect(
    recipe.eve?.some((file) => file.path === "agent/tools/deepResearch.ts")
  ).toBe(true);
  const installedFile = (file: string) => Bun.file(nodePath.join(cwd, file));
  await writeFile(
    nodePath.join(cwd, "probe-board-models.ts"),
    `import type { ModelSettings } from "./lib/ai/model-policy";
import type { modelPolicy } from "./lib/model-policy";
import type { AppConfig, Config } from "./lib/config";
// @ts-expect-error Board uploads follow its storage backend.
const uploads: AppConfig = { attachments: {} };
const noUploads: "attachments" extends keyof Config ? false : true = true;
type Settings = ModelSettings;
// @ts-expect-error Chat conversations own the preferred model.
const preferred: Settings = { model: "chat-only" };
// @ts-expect-error Board profiles do not use the Chat allowlist.
const limited: Settings = { modelIds: ["chat-only"] };
type NoPicker = Extract<keyof typeof modelPolicy, "model" | "modelIds"> extends never ? true : false;
const separate: NoPicker = true;
export { preferred, limited, separate, uploads, noUploads };
`
  );
  const chatOnly = [
    "lib/eve/attachment-type.ts",
    "lib/access-config.ts",
    "app/api/cron/cleanup/route.ts",
    "lib/conversations/single-creation.ts",
    "lib/conversations/single-turn.ts",
    "lib/eve/model-selection.ts",
    "lib/ai/web-chat-models.ts",
    "chatjs/generated/installed-creation.ts",
    "chatjs/generated/installed-submit-turn.ts",
    "chatjs/generated/installed-turn-models.ts",
    "integrations/factory/package.json",
    "lib/eve/installed-tools.test.ts",
    "app/(chat)/chat/[chatId]/page.tsx",
    "app/api/agent-conversations/route.ts",
    "app/api/eve/[...path]/route.ts",
  ];
  expect(
    await Promise.all(
      chatOnly.map(async (file) => await installedFile(file).exists())
    )
  ).toEqual(chatOnly.map(() => false));
  const boardFiles = [
    "components/composer/composer.tsx",
    "components/account-menu.tsx",
    "lib/eve/resolve-model.ts",
    "lib/db/auth-schema.ts",
    "next.config.ts",
    "app/(auth)/login/page.tsx",
    "app/settings/page.tsx",
    "app/board/[[...path]]/page.tsx",
    "app/api/board/[[...path]]/route.ts",
    "lib/board/board-client.ts",
    "lib/board/service.ts",
    "lib/board/channels.ts",
    "hosting/backend.ts",
    "agent/channels/slack.ts",
  ];
  expect(
    await Promise.all(
      boardFiles.map(async (file) => await installedFile(file).exists())
    )
  ).toEqual(boardFiles.map(() => true));
  expect(await installedFile("integrations/database.ts").text()).toContain(
    "lib/account-schema.ts"
  );
  expect(await installedFile("CHANNELS.md").text()).toContain("Slack");
  expect(
    await Bun.file(nodePath.join(cwd, "package.json")).json()
  ).toMatchObject({ chatjs: { backend: "postgres", hosting: "self-hosted" } });
  expect(await installedFile("agent.config.ts").exists()).toBe(false);
  const deployment = await Bun.file(nodePath.join(cwd, "vercel.json")).text();
  expect(deployment).not.toContain("experimentalTriggers");
  expect(
    await Bun.file(nodePath.join(cwd, boardRegistration)).text()
  ).toContain("plugins/search/board.slots");
  expect(await Bun.file(nodePath.join(cwd, chatSearch)).exists()).toBe(false);
  expect(await installedFile("integrations/board/slots.tsx").exists()).toBe(
    true
  );
  expect(
    await installedFile("chatjs/ui/search/search-results-view.tsx").exists()
  ).toBe(false);
  expect(
    await installedFile("chatjs/ui/search/search-command.tsx").exists()
  ).toBe(true);
  expect(await installedFile("agent/hooks/search.ts").exists()).toBe(false);
  expect(
    recipe.artifacts?.some((file) => file.content.includes("BoardAccount"))
  ).toBe(true);
  expect(
    recipe.artifacts?.some((file) =>
      file.content.includes('CREATE TABLE "EveChat"')
    )
  ).toBe(false);
  await expectBoardVersions(cwd);
  const sandboxFile = installedFile("agent/sandbox.ts");
  const originalSandbox = await sandboxFile.text();
  const rejectSandbox = async (...args: string[]) => {
    await rejects(
      run(cwd, ["node", cliEntry, "add", ...args, "--overwrite", "--yes"]),
      /does not support a selectable sandbox/u
    );
    expect(await sandboxFile.text()).toBe(originalSandbox);
  };
  await rejectSandbox("--sandbox-provider", "docker");
  await rejectSandbox("@chatjs/docker-sandbox");
  await run(cwd, ["bun", "run", "test:types"]);
  await rm(nodePath.join(cwd, "probe-board-models.ts"));
  await run(cwd, ["bun", "run", "lint"]);

  registryAvailable = false;
  try {
    await run(root, [
      "node",
      cliEntry,
      "create",
      replayName,
      "--yes",
      "--recipe",
      nodePath.join(cwd, recipePath),
    ]);
  } finally {
    registryAvailable = true;
  }
  const replay = nodePath.join(root, replayName);
  expect(await Bun.file(nodePath.join(replay, "agent/agent.ts")).exists()).toBe(
    true
  );
  await expectBoardVersions(replay);
  expect(await Bun.file(nodePath.join(replay, workerTool)).text()).toBe(
    await Bun.file(nodePath.join(cwd, workerTool)).text()
  );
  expect(await Bun.file(nodePath.join(replay, boardRegistration)).text()).toBe(
    await Bun.file(nodePath.join(cwd, boardRegistration)).text()
  );
  await Promise.all(
    (recipe.artifacts ?? []).map(async (artifact) => {
      expect(await Bun.file(nodePath.join(replay, artifact.path)).text()).toBe(
        artifact.content
      );
    })
  );

  const minimal = await createMinimalBoard("board-without-search");
  await checkStarterCommands(minimal, "board");
  const ghOnly = "board-github";
  await createBoard(ghOnly, {
    ...selection,
    channels: [],
    eve: ["integration/board-github"],
    plugins: [],
  });
  const github = nodePath.join(root, ghOnly);
  const githubFiles = [
    "lib/board/github.ts",
    "lib/board/channels.ts",
    "hosting/direct-github.ts",
  ];
  const repositoryFiles = [
    "FACTORY.md",
    "app/api/launcher/steps/route.ts",
    "lib/github.ts",
    "lib/launcher.ts",
    "lib/onboard.ts",
    "lib/setup.ts",
    "lib/board/services.ts",
    "agent/tools/github_issue.ts",
  ];
  await Promise.all(
    [minimal, github, cwd, replay].map(async (dir) => {
      const sync = dir !== minimal;
      const sandbox = dir === cwd || dir === replay;
      const file = (filename: string) => Bun.file(nodePath.join(dir, filename));
      await Promise.all([
        ...githubFiles.map(async (filename) => {
          expect(await file(filename).exists()).toBe(sync);
        }),
        ...repositoryFiles.map(async (filename) => {
          expect(await file(filename).exists()).toBe(sandbox);
        }),
      ]);
      const manifest = parsePackageJson(await file("package.json").text());
      expect(manifest.dependencies?.ai).toBeDefined();
      expect(Boolean(manifest.dependencies?.["@chat-adapter/github"])).toBe(
        sync
      );
      expect(Boolean(manifest.dependencies?.["@vercel/connect"])).toBe(sync);
      expect(Boolean(manifest.dependencies?.["@agent-browser/eve"])).toBe(
        sandbox
      );
      const env = await file(".env.example").text();
      const guide = await file("HOSTING.md").text();
      expect(env.includes("BOARD_GITHUB_APP_ID")).toBe(sync);
      expect(guide.includes("FACTORY.md")).toBe(sandbox);
      const providers = await file("lib/board/sync.ts").text();
      expect(providers.includes("githubSync")).toBe(sync);
      expect(providers).not.toContain("slackSync");
      expect(
        await file("chatjs/plugins/slack-delivery/board.slots.tsx").exists()
      ).toBe(false);
      expect(
        await file("app/api/workspace/slack-delivery/route.ts").exists()
      ).toBe(false);
      expect(manifest.dependencies?.["@chat-adapter/slack"]).toBeUndefined();
      expect(env).not.toContain("BOARD_SLACK_");
      expect(await file("hosting/sync.ts").exists()).toBe(false);
      expect(await file("lib/fixture-slack.ts").exists()).toBe(false);
      expect(await file("lib/board/slack.ts").exists()).toBe(false);
      expect(await workerFile(dir, "channels/slack.ts").exists()).toBe(sandbox);
    })
  );
  await run(github, ["bun", "run", "test:types"]);
  await Promise.all(
    [
      "hooks/credentials.ts",
      "lib/repository/credentials.ts",
      "lib/repository/git/git",
      "lib/factory/instructions.ts",
      "sandbox.ts",
      "tools/bash.ts",
      "instructions/factory.ts",
      "skills/open-pr/SKILL.md",
    ].map(async (file) => {
      expect(await workerFile(minimal, file).exists()).toBe(false);
      expect(await workerFile(cwd, file).exists()).toBe(true);
      expect(await workerFile(replay, file).exists()).toBe(true);
    })
  );
  await Promise.all(
    [
      "channels/eve.ts",
      "lib/board/auth.ts",
      "lib/board/model.ts",
      "lib/board/approval.ts",
      "tools/vb.ts",
      "instructions/board.ts",
      "tools/end_turn.ts",
    ].map(async (file) => {
      expect(await workerFile(minimal, file).exists()).toBe(true);
    })
  );
  expect(
    parseAgentRecipe(await Bun.file(nodePath.join(minimal, recipePath)).json())
      .selection.agent?.defaultTools
  ).toBe(false);
  const probe = nodePath.join(minimal, "check-application-exports.ts");
  await writeFile(probe, applicationExportProbe("board"));
  await run(minimal, ["bun", "run", "test:types"]);
  await rm(probe);
  expect(
    await Bun.file(nodePath.join(minimal, "agent/channels/slack.ts")).exists()
  ).toBe(false);
  const emptyUi = await Bun.file(
    nodePath.join(minimal, boardRegistration)
  ).text();
  expect(emptyUi).toContain("installedAppPlugins: readonly UiPlugin[] = []");
  expect(emptyUi).not.toContain("plugins/search");
  expect(await installedFile(picker).exists()).toBe(false);
  expect(
    await installedFile("chatjs/shared/artifacts/image-modal.tsx").exists()
  ).toBe(true);
  expect(
    await installedFile(
      "chatjs/plugins/video-viewer/viewer-action.tsx"
    ).exists()
  ).toBe(true);
}, 300_000);

// Keep one generated app across desktop packaging, plugin removals, reinstalls
// and external extensions. Each command retains its own timeout.
it("creates a Board and verifies plugin removal, reinstall and external extensions", async () => {
  const minimal = await createMinimalBoard("board-plugin-lifecycle");
  await verifyDesktopLifecycle(minimal, cliEntry);
  const boardSearch = "chatjs/plugins/search/board-search.tsx";
  const sharedSearch = "chatjs/ui/search/use-search.ts";
  const exists = async (file: string) =>
    await Bun.file(nodePath.join(minimal, file)).exists();
  expect(await exists(picker)).toBe(false);
  await run(minimal, ["node", cliEntry, "add", "attachment-uploads", "--yes"]);
  expect(await exists(picker)).toBe(true);
  expect(await exists(`${uploadRoot}/attach-files.tsx`)).toBe(true);
  expect(await exists(`${uploadRoot}/uploads.ts`)).toBe(false);
  expect(await exists("app/(chat)/api/files/upload/route.ts")).toBe(false);
  await run(minimal, ["bun", "run", "test:types"]);
  await run(minimal, [
    "node",
    cliEntry,
    "remove",
    "attachment-uploads",
    "--yes",
  ]);
  expect(await exists(picker)).toBe(false);
  await rejects(
    run(minimal, ["node", cliEntry, "add", "image-gallery", "--yes"]),
    /image-gallery has no integration for Board/u
  );
  expect(await exists("chatjs/plugins/image-gallery/chat.slots.tsx")).toBe(
    false
  );
  await verifyFileViewers(
    minimal,
    cliEntry,
    "components/board/attachments.tsx"
  );
  const titleRoute = "app/api/board-ai/titles/[root]/route.ts";
  const suggestionRoute =
    "app/api/board-ai/suggestions/[root]/[reply]/route.ts";
  const generation = "chatjs/shared/board/generation-queries.ts";
  expect(await exists(generation)).toBe(false);
  await run(minimal, ["node", cliEntry, "add", "ai-titles", "--yes"]);
  expect(await exists(generation)).toBe(true);
  expect(await exists(titleRoute)).toBe(true);
  expect(await exists(suggestionRoute)).toBe(false);
  expect(await exists("chatjs/plugins/ai-titles/title-queries.ts")).toBe(false);
  await run(minimal, [
    "node",
    cliEntry,
    "add",
    "followup-suggestions",
    "--yes",
  ]);
  expect(await exists(suggestionRoute)).toBe(true);
  expect(await exists("agent/hooks/followup-suggestions.ts")).toBe(false);
  await run(minimal, ["node", cliEntry, "remove", "ai-titles", "--yes"]);
  expect(await exists(titleRoute)).toBe(false);
  expect(await exists(generation)).toBe(true);
  await run(minimal, [
    "node",
    cliEntry,
    "remove",
    "followup-suggestions",
    "--yes",
  ]);
  expect(await exists(suggestionRoute)).toBe(false);
  expect(await exists(generation)).toBe(false);
  await run(minimal, [
    "node",
    cliEntry,
    "add",
    "@chatjs/followup-suggestions",
    "--yes",
  ]);
  expect(await exists(suggestionRoute)).toBe(true);
  const feedbackRoute = "app/api/feedback/route.ts";
  const feedbackSchema = "chatjs/plugins/feedback/database/tables.ts";
  expect(await exists(feedbackRoute)).toBe(false);
  expect(await exists(feedbackSchema)).toBe(false);
  await run(minimal, ["node", cliEntry, "add", "feedback", "--yes"]);
  expect(await exists(feedbackRoute)).toBe(true);
  expect(await exists(feedbackSchema)).toBe(true);
  expect(await exists("chatjs/plugins/feedback/router.ts")).toBe(false);
  await run(minimal, ["node", cliEntry, "remove", "feedback", "--yes"]);
  expect(await exists(feedbackRoute)).toBe(false);
  expect(await exists(feedbackSchema)).toBe(true);
  await run(minimal, ["node", cliEntry, "add", "@chatjs/feedback", "--yes"]);
  expect(await exists(feedbackRoute)).toBe(true);
  const markdown = async (command: "add" | "remove", id: string) => {
    await run(minimal, ["node", cliEntry, command, id, "--yes"]);
    const ui = await Bun.file(nodePath.join(minimal, boardRegistration)).text();
    expect(ui.includes(`plugins/${id}/markdown`)).toBe(command === "add");
    expect(await exists(`chatjs/plugins/${id}/markdown.ts`)).toBe(
      command === "add"
    );
  };
  expect(await exists("chatjs/plugins/streamdown-math/markdown.ts")).toBe(
    false
  );
  expect(await exists("chatjs/plugins/streamdown-mermaid/markdown.ts")).toBe(
    false
  );
  await markdown("add", "streamdown-math");
  await markdown("add", "streamdown-mermaid");
  await run(minimal, ["bun", "run", "test:types"]);
  await markdown("remove", "streamdown-math");
  await markdown("remove", "streamdown-mermaid");
  await markdown("add", "streamdown-math");
  await markdown("add", "streamdown-mermaid");
  expect(await exists(boardSearch)).toBe(false);
  expect(await exists(chatSearch)).toBe(false);
  expect(await exists(sharedSearch)).toBe(false);
  await run(minimal, ["node", cliEntry, "add", "search", "--yes"]);
  expect(await exists(boardSearch)).toBe(true);
  expect(await exists(sharedSearch)).toBe(true);
  expect(await exists(chatSearch)).toBe(false);
  await run(minimal, ["node", cliEntry, "remove", "search", "--yes"]);
  expect(await exists(boardSearch)).toBe(false);
  expect(await exists(sharedSearch)).toBe(false);
  await run(minimal, ["node", cliEntry, "add", "@chatjs/search", "--yes"]);
  await run(minimal, ["node", cliEntry, "sync"]);
  expect(
    await Bun.file(nodePath.join(minimal, boardRegistration)).text()
  ).toContain("plugins/search/board.slots");
  expect(await exists(chatSearch)).toBe(false);
  await reinstallBoardPlugins(minimal, cliEntry);
  await run(minimal, ["bun", "run", "test:types"]);
  await verifyBoardExtensions(root, minimal, cliEntry);
}, 600_000);

const gatewaySource = (gateway: string): string => {
  if (gateway === "acme") {
    return `http://127.0.0.1:${registryServer.port}/gateway.json`;
  }
  return gateway;
};

const storageArguments = (gateway: string): string[] => {
  if (gateway === "acme") {
    return [
      "--storage-provider",
      `http://127.0.0.1:${registryServer.port}/external-storage.json`,
      "--storage-config",
      '{"bucket":"test"}',
    ];
  }
  if (gateway === "openai") {
    return [
      "--storage-provider",
      "s3",
      "--storage-config",
      '{"bucket":"test","region":"us-east-1"}',
    ];
  }
  return [];
};

it.each([
  [
    "unsupported-video",
    "openai",
    "--video-generation-tool",
    "generate-video",
    "vercel-blob",
    "supporting video",
  ],
  [
    "memory-image",
    "vercel",
    "--image-generation-tool",
    "generate-image",
    "memory",
    "persistent storage",
  ],
])(
  "rejects invalid create before writing source: %s",
  async (name, gateway, flag, tool, storage, message) => {
    await rejects(
      run(root, [
        "node",
        cliEntry,
        "create",
        name,
        "--yes",
        "--no-electron",
        "--gateway",
        gateway,
        flag,
        tool,
        "--storage-provider",
        storage,
        "--storage-config",
        "{}",
      ]),
      (reason: unknown) => {
        expect(() => {
          throw reason;
        }).toThrow(message);
        return true;
      }
    );
    expect(
      await Bun.file(nodePath.join(root, name, "package.json")).exists()
    ).toBe(false);
  }
);
const toolArguments = (gateway: string): string[] => {
  if (gateway === "vercel") {
    return [
      "--mcp",
      "--attachments",
      "--video-generation-tool",
      "generate-video",
      "--image-generation-tool",
      "generate-image",
      "--sandbox-provider",
      "vercel",
    ];
  }
  if (gateway === "acme") {
    return [
      "--video-generation-tool",
      `http://127.0.0.1:${registryServer.port}/external-video.json`,
      "--image-generation-tool",
      `http://127.0.0.1:${registryServer.port}/external-image.json`,
    ];
  }
  return [];
};

const verifyGatewayInstallation = async (cwd: string, gateway: string) => {
  if (gateway === "vercel") {
    const report = await Bun.$`node ${cliEntry} setup --json`
      .cwd(cwd)
      .env({
        ...process.env,
        BLOB_READ_WRITE_TOKEN: "",
        BLOB_STORE_ID: "",
        VERCEL_OIDC_TOKEN: "",
      })
      .quiet()
      .nothrow();
    expect(report.exitCode).toBe(1);
    const { plugins } = requireJsonObject(report.json(), "setup report");
    expect(plugins).toContainEqual(
      expect.objectContaining({
        name: "attachment-uploads",
        configuration: "incomplete",
        missing: [
          "Vercel Blob credentials (BLOB_READ_WRITE_TOKEN or VERCEL_OIDC_TOKEN + BLOB_STORE_ID)",
        ],
      })
    );

    const beforeGateway = await readFile(
      nodePath.join(cwd, "chatjs/providers/gateway-defaults.ts"),
      "utf-8"
    );

    await rejects(
      run(cwd, [
        "node",
        cliEntry,
        "add",
        "--gateway",
        "openai",
        "--replace",
        "--yes",
      ]),
      (reason: unknown) => {
        expect(() => {
          throw reason;
        }).toThrow("supporting video");
        return true;
      }
    );

    await rejects(
      run(cwd, [
        "node",
        cliEntry,
        "add",
        "--storage-provider",
        "memory",
        "--storage-config",
        "{}",
        "--replace",
        "--yes",
      ]),
      (reason: unknown) => {
        expect(() => {
          throw reason;
        }).toThrow("persistent storage");
        return true;
      }
    );
    expect(
      await readFile(
        nodePath.join(cwd, "chatjs/providers/gateway-defaults.ts"),
        "utf-8"
      )
    ).toBe(beforeGateway);
    await run(nodePath.join(cwd, "electron"), [
      "bun",
      "install",
      "--ignore-scripts",
    ]);
    // Native source imports generated branding; prepare it before linting the companion.
    await run(nodePath.join(cwd, "electron"), ["bun", "run", "prebuild"]);
    await run(cwd, ["bun", "run", "lint"]);
  }
};

const verifyOptionalToolFiles = async (
  cwd: string,
  gateway: string
): Promise<void> => {
  expect(
    await Bun.file(
      nodePath.join(cwd, "tools/platform/generate-image.ts")
    ).exists()
  ).toBe(false);
  expect(
    await Bun.file(
      nodePath.join(cwd, "components/part/generate-image.tsx")
    ).exists()
  ).toBe(false);
  if (gateway !== "vercel") {
    expect(
      await Bun.file(
        nodePath.join(cwd, "chatjs/tools/generate-image/tool.ts")
      ).exists()
    ).toBe(false);
    expect(
      await readFile(nodePath.join(cwd, "chatjs/generated/ui.ts"), "utf-8")
    ).not.toContain("generate-image/renderer");
  }
  expect(
    await Bun.file(
      nodePath.join(cwd, "tests/eve-sandbox-lifecycle.e2e.ts")
    ).exists()
  ).toBe(false);
  expect(
    await Bun.file(
      nodePath.join(cwd, "tools/platform/generate-video.ts")
    ).exists()
  ).toBe(false);
  expect(
    await Bun.file(
      nodePath.join(cwd, "components/part/generate-video.tsx")
    ).exists()
  ).toBe(false);
  expect(
    await Bun.file(
      nodePath.join(cwd, "chatjs/tools/generate-video/tool.ts")
    ).exists()
  ).toBe(gateway === "vercel");
  expect(
    await readFile(nodePath.join(cwd, "lib/model-policy.ts"), "utf-8")
  ).not.toMatch(/(?:image|video):\s*\{[^}]*\benabled:/u);
};

for (const gateway of [...GATEWAYS, "acme"]) {
  const electronFlag = gateway === "vercel" ? "--electron" : "--no-electron";
  it(`${gateway}: independently installed ChatJS app typechecks and loads the registry adapter`, async () => {
    const cwd = nodePath.join(root, gateway);
    await run(root, [
      "node",
      cliEntry,
      "create",
      gateway,
      "--gateway",
      gatewaySource(gateway),
      ...storageArguments(gateway),
      "--yes",
      electronFlag,
      ...toolArguments(gateway),
    ]);
    await verifyGatewayInstallation(cwd, gateway);
    if (gateway === "openrouter") {
      expect(
        await readFile(
          nodePath.join(cwd, "chatjs/generated/installed-tools.ts"),
          "utf-8"
        )
      ).toContain("new Set([])");
      const envExample = await readFile(
        nodePath.join(cwd, ".env.example"),
        "utf-8"
      );
      expect(envExample).not.toMatch(
        /^(?:TAVILY_API_KEY|FIRECRAWL_API_KEY|MCP_ENCRYPTION_KEY)=/mu
      );
      expect(envExample).toMatch(/^BLOB_READ_WRITE_TOKEN=/mu);
    }

    await verifyOptionalToolFiles(cwd, gateway);
    const manifestPath = nodePath.join(cwd, "package.json");
    const manifest = parsePackageJson(await readFile(manifestPath, "utf-8"));
    const dependencies = requireJsonObject(
      manifest.dependencies,
      "dependencies"
    );
    if (gateway === "vercel") {
      expect(dependencies["@vercel/sandbox"]).toBeUndefined();
      expect(
        await Bun.file(
          nodePath.join(cwd, "chatjs/tools/generate-image/tool.ts")
        ).exists()
      ).toBe(true);
      expect(
        await readFile(nodePath.join(cwd, "chatjs/generated/ui.ts"), "utf-8")
      ).toContain("generate-image/renderer");
    }

    const sdks = builtInGateways.map((item) => ({
      id: item.meta.chatjs.id,
      dependency: item.dependencies
        ?.find(
          (spec) =>
            spec.startsWith("@ai-sdk/") || spec.startsWith("@openrouter/")
        )
        ?.replace(/@[^@]+$/u, ""),
    }));
    const selectedSdk = sdks.find(
      (item) => item.id === (gateway === "acme" ? "openai-compatible" : gateway)
    )?.dependency;
    if (selectedSdk === undefined) {
      expect.unreachable(`Missing SDK for gateway ${gateway}`);
    }
    for (const { dependency } of sdks) {
      if (dependency !== undefined && dependency !== selectedSdk) {
        expect(dependencies[dependency]).toBeUndefined();
      }
    }
    expect(dependencies["@chat-js/gateways"]).toBeUndefined();
    expect(
      await Bun.file(
        nodePath.join(cwd, "node_modules/@chat-js/gateways/package.json")
      ).exists()
    ).toBe(false);
    expect(
      await Bun.file(
        nodePath.join(cwd, "chatjs/core/gateway/runtime.ts")
      ).exists()
    ).toBe(true);

    if (gateway === "acme") {
      expect(dependencies["@vercel/sandbox"]).toBeUndefined();
      expect(
        await readFile(
          nodePath.join(cwd, "chatjs/tools/acme-video/chatjs.json"),
          "utf-8"
        )
      ).toContain("ACME_VIDEO_KEY");
      expect(
        await readFile(nodePath.join(cwd, "chatjs/generated/ui.ts"), "utf-8")
      ).not.toContain("tool-generateVideo");
      expect(
        await readFile(
          nodePath.join(cwd, "chatjs/tools/acme-image/chatjs.json"),
          "utf-8"
        )
      ).toContain("ACME_IMAGE_KEY");
      await writeFile(
        nodePath.join(cwd, "verify-execution.ts"),
        `import assert from "node:assert/strict";
import {tools} from "./integrations/tools/execution";
import type { ToolContext } from "eve/tools";
const unavailable = () => { throw new Error("Unexpected resource access"); };
const context: ToolContext = { callId: "fixture", toolName: "fixture", messages: [], abortSignal: new AbortController().signal, session: { id: "fixture", auth: { current: null, initiator: null }, turn: { id: "turn", sequence: 0 } }, emitData: unavailable, getSandbox: unavailable, getToken: unavailable, requireAuth: unavailable, to: unavailable, channel: { kind: "http", metadata: {} } };
assert.ok(tools.generateVideo.execute);
assert.deepEqual(await tools.generateVideo.execute({subject: "ocean"}, context), {asset: "ocean"});
assert.ok(tools.generateImage.execute);
assert.deepEqual(await tools.generateImage.execute({subject: "mountains"}, context), {asset: "mountains"});
`
      );
      await run(cwd, ["env", "PLAYWRIGHT=True", "bun", "verify-execution.ts"]);
      expect(dependencies["@vercel/blob"]).toBeUndefined();
      expect(dependencies["@aws-sdk/client-s3"]).toBeUndefined();
      await writeFile(
        nodePath.join(cwd, "verify-storage.ts"),
        `import { Files } from "files-sdk";
import { createStorageAdapter } from "./chatjs/providers/storage";
import { storageOptions, storageId, storageEnvRequirements } from "./chatjs/providers/storage-options";
import assert from "node:assert/strict";
assert.equal(storageId, "acme-bucket");
assert.equal(storageEnvRequirements[0]?.options[0]?.[0], "ACME_STORAGE_TOKEN");
const files = new Files({adapter: createStorageAdapter(storageOptions)});
await files.upload("test.txt", new Blob(["hello"]));
assert.equal(await (await files.download("test.txt")).text(), "hello");
await files.delete("test.txt");
assert.equal(await files.exists("test.txt"), false);
`
      );
      await run(cwd, ["bun", "verify-storage.ts"]);
    }
    if (gateway === "openai") {
      const storagePatch = [
        "--storage-provider",
        "s3",
        "--storage-config",
        '{"bucket":"updated"}',
      ];
      const add = async (...args: string[]) => {
        await run(cwd, ["node", cliEntry, "add", ...args, "--yes"]);
      };
      // Provider replacement cannot overwrite inferred shadcn destinations.
      await rejects(
        add("--plugin", "model-preferences", ...storagePatch),
        /Cannot safely overwrite inferred installer destinations/u
      );
      await add("--plugin", "model-preferences");
      // A patch to the active provider preserves the region selected at create.
      await add(...storagePatch);
      const options = await readFile(
        nodePath.join(cwd, "chatjs/providers/storage-options.ts"),
        "utf-8"
      );
      expect(options).toContain("updated");
      expect(options).toContain("us-east-1");
      expect(options).not.toContain("AWS_REGION");
      const descriptor = nodePath.join(
        cwd,
        "chatjs/plugins/model-preferences/plugin.json"
      );
      expect(await Bun.file(descriptor).exists()).toBe(true);
      await run(cwd, [
        "node",
        cliEntry,
        "remove",
        "--plugin",
        "model-preferences",
        "--yes",
      ]);
      expect(await Bun.file(descriptor).exists()).toBe(false);
      expect(dependencies["@aws-sdk/client-s3"]).toBeDefined();
      expect(dependencies["@vercel/blob"]).toBeUndefined();
    }

    const other = gateway === "vercel" ? "openai" : "vercel";
    await writeFile(
      nodePath.join(cwd, "gateway-type-check.ts"),
      `import type {ModelSettings} from "./lib/ai/model-policy";
import { getActiveGateway } from "./lib/ai/active-gateway";
// Live provider catalogs may expose IDs newer than the SDK literal suggestions.
getActiveGateway().createLanguageModel("new/model-from-live-catalog");
getActiveGateway().createImageModel?.("new/image-from-live-catalog");
getActiveGateway().createVideoModel?.("new/video-from-live-catalog");
// @ts-expect-error An uninstalled gateway must not typecheck.
({gateway:"${other}"} satisfies ModelSettings);
${
  gateway === "vercel" || gateway === "openai"
    ? `// @ts-expect-error Preserve the selected SDK's model ID type across package declarations.
({curatedDefaults:["not-a-model"]} satisfies ModelSettings);`
    : ""
}
// @ts-expect-error Feature models are owned by the selected tool.
({tools:{video:{default:"video"}}} satisfies ModelSettings);
`
    );
    if (gateway === "vercel") {
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "attach-workspace-file",
        "--yes",
      ]);
      const index = await readFile(
        nodePath.join(cwd, "chatjs/generated/tools.ts"),
        "utf-8"
      );
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "attach-workspace-file",
        "--yes",
      ]);
      expect(
        await readFile(nodePath.join(cwd, "chatjs/generated/tools.ts"), "utf-8")
      ).toBe(index);
      await run(cwd, [
        "bunx",
        "--bun",
        "shadcn@4.21.0",
        "add",
        "@chatjs/deep-research",
        "--yes",
      ]);
      await run(cwd, ["node", cliEntry, "sync"]);
      expect(
        await Bun.file(
          nodePath.join(cwd, "agent/tools/deepResearch.ts")
        ).exists()
      ).toBe(true);
      expect(
        await Bun.file(
          nodePath.join(cwd, "agent/lib/research/configuration.ts")
        ).exists()
      ).toBe(true);
      expect(
        await readFile(
          nodePath.join(cwd, "chatjs/generated/installed-tools.ts"),
          "utf-8"
        )
      ).toContain("deepResearch");
      expect(
        await readFile(nodePath.join(cwd, "chatjs/generated/ui.ts"), "utf-8")
      ).not.toContain("deepResearch");
      // Raw shadcn installs have no publisher receipt. The workflow works
      // independently, but adding a publishing hook needs an explicit source.
      await rejects(
        run(cwd, ["node", cliEntry, "add", "research-reports", "--yes"]),
        /cannot verify the source of deepResearch/u
      );
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "@chatjs/deep-research",
        "--yes",
        "--overwrite",
      ]);
      await run(cwd, ["node", cliEntry, "add", "research-reports", "--yes"]);
      const controls = nodePath.join(
        cwd,
        "chatjs/generated/installed-tool-ui.ts"
      );
      const native = nodePath.join(cwd, "agent/tools/deepResearch.ts");
      const original = await readFile(native, "utf-8");
      expect(await readFile(controls, "utf-8")).toContain("tool-deepResearch");
      await run(cwd, ["node", cliEntry, "remove", "research-reports", "--yes"]);
      expect(await readFile(controls, "utf-8")).not.toContain(
        "tool-deepResearch"
      );
      expect(await readFile(native, "utf-8")).toBe(original);
      await run(cwd, ["node", cliEntry, "add", "research-reports", "--yes"]);
      expect(await readFile(native, "utf-8")).toBe(original);
    }
    await run(cwd, ["bun", "run", "test:types"]);
    await writeFile(
      nodePath.join(cwd, "probe.ts"),
      `import { Gateway } from "./chatjs/providers/gateway";
import assert from "node:assert/strict";
assert.equal(new Gateway().type, "${gateway}");
assert.equal(new Gateway().createVideoModel === null, ${gateway !== "vercel"});
assert.equal(new Gateway().createImageModel === null, ${gateway === "openrouter"});
`
    );
    await run(cwd, ["bunx", "--no-install", "tsx", "probe.ts"]);

    if (gateway === "acme") {
      const registryPort = registryServer.port ?? 0;
      await writeFile(
        nodePath.join(cwd, "probe-generation.ts"),
        `import assert from "node:assert/strict";
import { generateText } from "ai";
process.env.DATABASE_URL = "postgres://fixture:fixture@127.0.0.1/fixture";
process.env.AUTH_SECRET = "fixture-secret";
process.env.EVE_GATEWAY_SECRET = "fixture-eve-gateway-secret-at-least-32-characters";
process.env.EVE_INTERNAL_ORIGIN = "http://localhost:3000";
process.env.WORKFLOW_POSTGRES_URL = process.env.DATABASE_URL;
process.env.ACME_BASE_URL = "http://127.0.0.1:${registryPort}/v1";
process.env.ACME_API_KEY = "fixture-key";
const { getActiveGateway } = await import("./lib/ai/active-gateway");
const result = await generateText({ model: getActiveGateway().createLanguageModel("gpt-5-mini"), prompt: "Hello" });
assert.equal(result.text, "External gateway works.");
`
      );
      await run(cwd, ["bunx", "--no-install", "tsx", "probe-generation.ts"]);
    }

    // Parse the actual generated config, including model defaults, without provider calls.
    await writeFile(
      nodePath.join(cwd, "probe-config.ts"),
      `import { getProvider } from "files-sdk/providers";
import { modelPolicy as config } from "./lib/model-policy";
import { config as web } from "./lib/config";
import { defineModelPolicy } from "./lib/ai/model-policy";
import { gatewayType } from "./chatjs/providers/gateway-defaults";
import assert from "node:assert/strict";
assert.ok(getProvider("vercel-blob"));
assert.equal("attachments" in web, false);
assert.equal("ai" in web, false);
assert.equal("agentOptions" in web, false);
assert.equal(gatewayType, "${gateway}");
assert.equal("tools" in config, false);
assert.equal("gateway" in config, false);
assert.throws(() => defineModelPolicy({ gateway: "${other}" }));
assert.throws(() => defineModelPolicy({ disabledModels: [""] }));
${
  gateway === "vercel"
    ? `const { processFilesForUpload } = await import("./chatjs/plugins/attachment-uploads/upload-prep");
const photo = new File(["sample"], "flowers.jpg", { type: "image/jpeg" });
const markdown = new File(["note"], "notes.md", { type: "text/markdown" });
const { attachmentPolicy } = await import("./lib/eve/attachment-type");
const prepared = await processFilesForUpload([photo, markdown], attachmentPolicy);
assert.deepEqual(prepared.files, [photo, markdown]);
assert.equal(prepared.error, undefined);`
    : ""
}

`
    );
    await run(cwd, ["bunx", "--no-install", "tsx", "probe-config.ts"]);
    if (gateway === "vercel") {
      await Promise.all(
        ["gateway-type-check.ts", "probe.ts", "probe-config.ts"].map(
          async (name) => {
            await rm(nodePath.join(cwd, name));
          }
        )
      );
      await run(cwd, ["bun", "run", "lint"]);
      // Reinstall the full selection while preserving user-authored registrations.
      expect(
        await Bun.file(
          nodePath.join(cwd, "app/(chat)/api/files/upload/route.ts")
        ).exists()
      ).toBe(true);
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "attachment-uploads",
        "mcp",
        "--yes",
      ]);
      await run(cwd, ["bun", "run", "format"]);
      await run(cwd, ["node", cliEntry, "sync"]);
      expect(
        await Bun.file(
          nodePath.join(cwd, "app/(chat)/api/files/upload/route.ts")
        ).exists()
      ).toBe(true);
      expect(
        await readFile(nodePath.join(cwd, "agent/sandbox.ts"), "utf-8")
      ).toContain("VercelSandbox.environment()");
      await run(cwd, ["bun", "run", "test:types"]);
      await run(cwd, ["bun", "run", "lint"]);
      expect(
        await readFile(
          nodePath.join(cwd, "chatjs/generated/installed-uploads.ts"),
          "utf-8"
        )
      ).toContain("attachmentUploads");

      await rejects(
        run(cwd, [
          "node",
          cliEntry,
          "add",
          "--storage-provider",
          "s3",
          "--storage-config",
          '{"bucket":"replacement","region":"us-east-1"}',
          "--yes",
        ]),
        (reason: unknown) => {
          expect(() => {
            throw reason;
          }).toThrow("--replace");
          return true;
        }
      );
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "--storage-provider",
        "s3",
        "--storage-config",
        '{"bucket":"replacement","region":"us-east-1"}',
        "--replace",
        "--yes",
      ]);
      const storageOptions = await readFile(
        nodePath.join(cwd, "chatjs/providers/storage-options.ts"),
        "utf-8"
      );
      expect(storageOptions).toContain("replacement");
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "--storage-provider",
        "s3",
        "--yes",
      ]);
      expect(
        await readFile(
          nodePath.join(cwd, "chatjs/providers/storage-options.ts"),
          "utf-8"
        )
      ).toBe(storageOptions);
      await run(cwd, ["bun", "run", "format"]);
      await run(cwd, ["bun", "run", "test:types"]);
      await run(cwd, ["bun", "run", "lint"]);
      const longDirectory = nodePath.join(cwd, "chatjs/tools/long-renderer");
      await mkdir(longDirectory);
      const toolExport =
        "attachWorkspaceFileWithAnIntentionallyLongNameForFormattingVerification";
      const rendererExport =
        "AttachWorkspaceFileRendererWithAnIntentionallyLongNameForFormattingVerification";
      await writeFile(
        nodePath.join(longDirectory, "tool.ts"),
        `export { attach_workspace_file as ${toolExport} } from "../attach-workspace-file/tool";\n`
      );
      await writeFile(
        nodePath.join(longDirectory, "renderer.tsx"),
        `export { AttachWorkspaceFileRenderer as ${rendererExport} } from "../attach-workspace-file/renderer";\n`
      );
      await writeFile(
        nodePath.join(longDirectory, "chatjs.json"),
        JSON.stringify({
          contractVersion: 1,
          id: "long-renderer",
          kind: "tool",
          tools: [{ rendererExport, toolExport }],
        })
      );
      await run(cwd, ["node", cliEntry, "sync"]);
      await run(cwd, ["bun", "run", "format"]);
      await run(cwd, ["node", cliEntry, "sync"]);
      await run(cwd, ["bun", "run", "lint"]);
    }
    expect(
      await Bun.file(
        nodePath.join(cwd, "lib/ai/gateways/openrouter-gateway.ts")
      ).exists()
    ).toBe(false);
  }, 180_000);
}

it("Coding installs ordinary EVE files without Board access in Chat and standalone", async () => {
  await Promise.all(
    (["none", "chat"] as const).map(async (app) => {
      const directory = `coding-${app}`;
      const cwd = nodePath.join(root, directory);
      await run(root, [
        "node",
        cliEntry,
        "create",
        directory,
        "--yes",
        "--app",
        app,
        "--agent-preset",
        "coding",
      ]);
      await checkStarterCommands(cwd, app);
      const file = (name: string) =>
        Bun.file(nodePath.join(cwd, "agent", name));
      expect(await file("tools/bash.ts").text()).toContain("eve/tools/bash");
      expect(await file("skills/code-review/SKILL.md").exists()).toBe(true);
      expect(await file("instructions/coding.ts").exists()).toBe(true);
      expect(await file("hooks/credentials.ts").exists()).toBe(false);
      expect(await file("instructions/factory.ts").exists()).toBe(false);
      if (app === "chat") {
        const search = "tools/web_search.ts";
        const before = await file(search).text();
        const plugin = "streamdown-math";
        const binding = nodePath.join(
          cwd,
          "chatjs/plugins",
          plugin,
          "markdown.ts"
        );
        await run(cwd, ["node", cliEntry, "add", plugin, "--yes"]);
        expect(await Bun.file(binding).exists()).toBe(true);
        await run(cwd, ["node", cliEntry, "remove", plugin, "--yes"]);
        expect(await Bun.file(binding).exists()).toBe(false);
        expect(await file(search).text()).toBe(before);
        await run(cwd, ["bun", "run", "eve", "info", "--json"]);
      }
      await run(cwd, [
        "bun",
        "run",
        app === "chat" ? "test:types" : "agent:info",
      ]);
    })
  );
}, 180_000);

it("native tools: a minimal scaffold installs external EVE tools and preserves durable usage", async () => {
  const cwd = nodePath.join(root, "native");
  await run(root, [
    "node",
    cliEntry,
    "create",
    "native",
    "--gateway",
    "openai",
    "--yes",
    "--no-electron",
  ]);
  await run(cwd, [
    "node",
    cliEntry,
    "add",
    `http://127.0.0.1:${registryServer.port}/paid-counter.json`,
    "--yes",
  ]);
  const manifest = parsePackageJson(
    await readFile(nodePath.join(cwd, "package.json"), "utf-8")
  );
  const dependencies = requireJsonObject(manifest.dependencies, "dependencies");
  expect(dependencies["@vercel/sandbox"]).toBeUndefined();
  expect(dependencies["@tavily/core"]).toBeUndefined();
  expect(dependencies["@mendable/firecrawl-js"]).toBeUndefined();
  await run(cwd, ["bun", "run", "test:types"]);
  await verifyNativeToolRuntime(cwd);
}, 240_000);

for (const installAtCreation of [false, true]) {
  it(`MCP: create ${installAtCreation ? "with" : "without"} MCP and add preserve core, UI order and setup errors`, async () => {
    const name = `mcp-${installAtCreation ? "installed" : "omitted"}`;
    const cwd = nodePath.join(root, name);
    await run(root, [
      "node",
      cliEntry,
      "create",
      name,
      "--gateway",
      "openai",
      "--yes",
      "--no-electron",
      installAtCreation ? "--mcp" : "--no-mcp",
      ...(installAtCreation
        ? ["--attachments", "--sandbox-provider", "vercel"]
        : []),
    ]);
    await Promise.all(
      ["app/(chat)/api/files/upload/route.ts"].map(async (file) => {
        expect(await Bun.file(nodePath.join(cwd, file)).exists()).toBe(
          installAtCreation
        );
      })
    );
    const source = "app/api/mcp/oauth/callback/route.ts";
    expect(await Bun.file(nodePath.join(cwd, source)).exists()).toBe(
      installAtCreation
    );
    expect(
      await readFile(nodePath.join(cwd, "lib/db/schema.ts"), "utf-8")
    ).not.toContain('"McpConnector"');
    expect(
      await Bun.file(
        nodePath.join(cwd, "chatjs/plugins/mcp/database/tables.ts")
      ).exists()
    ).toBe(installAtCreation);
    expect(
      await Bun.file(
        nodePath.join(cwd, "chatjs/plugins/mcp/result.ts")
      ).exists()
    ).toBe(installAtCreation);
    expect(
      await readFile(nodePath.join(cwd, "lib/model-policy.ts"), "utf-8")
    ).not.toMatch(/\bmcp:/u);
    if (!installAtCreation) {
      await run(cwd, ["bun", "run", "test:types"]);
      await run(cwd, ["node", cliEntry, "add", "mcp", "--yes"]);
    }
    expect(await Bun.file(nodePath.join(cwd, source)).exists()).toBe(true);
    expect(
      await readFile(
        nodePath.join(cwd, "chatjs/plugins/mcp/database/tables.ts"),
        "utf-8"
      )
    ).toContain('"McpConnector"');
    expect(
      await readFile(
        nodePath.join(cwd, "chatjs/generated/installed-database.ts"),
        "utf-8"
      )
    ).toContain("chatjs/plugins/mcp/database/tables.ts");
    expect(
      await readFile(
        nodePath.join(cwd, "chatjs/generated/installed-routers.ts"),
        "utf-8"
      )
    ).toContain('import mcpRouter from "@/chatjs/plugins/mcp/router"');
    const composer = await readFile(
      nodePath.join(cwd, "composer-controls.ts"),
      "utf-8"
    );
    const settings = await readFile(
      nodePath.join(cwd, "components/settings/settings-nav.tsx"),
      "utf-8"
    );
    await run(cwd, ["node", cliEntry, "sync"]);
    expect(
      await readFile(nodePath.join(cwd, "composer-controls.ts"), "utf-8")
    ).toBe(composer);
    expect(
      await readFile(
        nodePath.join(cwd, "components/settings/settings-nav.tsx"),
        "utf-8"
      )
    ).toBe(settings);
    await run(cwd, ["bun", "run", "test:types"]);
    await writeFile(
      nodePath.join(cwd, "mcp-setup-probe.ts"),
      `import assert from "node:assert/strict";
import descriptor from "./chatjs/plugins/mcp/plugin.json";
import { requireCredentials } from "./chatjs/shared/setup/required-credentials";
assert.throws(() => requireCredentials("mcp", descriptor.envRequirements, {NODE_ENV: "test"}), /Missing credentials for mcp: MCP_ENCRYPTION_KEY/);
requireCredentials("mcp", descriptor.envRequirements, {NODE_ENV: "test", MCP_ENCRYPTION_KEY: "test"});
`
    );
    await run(cwd, ["bun", "mcp-setup-probe.ts"]);
    if (!installAtCreation) {
      const previousConfig = `${await readFile(nodePath.join(cwd, "lib/model-policy.ts"), "utf-8")}\n// User model configuration remains editable.\n`;
      await writeFile(
        nodePath.join(cwd, "lib/model-policy.ts"),
        previousConfig
      );
      const gatewayCore = nodePath.join(cwd, "chatjs/core/gateway/runtime.ts");
      const editedCore = `${await readFile(gatewayCore, "utf-8")}\n// Local gateway runtime customization.\n`;
      await writeFile(gatewayCore, editedCore);
      await rejects(
        run(cwd, [
          "node",
          cliEntry,
          "add",
          "--gateway",
          "openai-compatible",
          "--yes",
        ]),
        (reason: unknown) => {
          expect(() => {
            throw reason;
          }).toThrow("--replace");
          return true;
        }
      );
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "--gateway",
        "openai-compatible",
        "--replace",
        "--yes",
      ]);
      expect(await readFile(gatewayCore, "utf-8")).toBe(editedCore);
      const switchedManifest = parsePackageJson(
        await readFile(nodePath.join(cwd, "package.json"), "utf-8")
      );
      expect(
        switchedManifest.dependencies?.["@chat-js/gateways"]
      ).toBeUndefined();
      // A gateway-generated env update must not look like a user edit during
      // a subsequent storage replacement.
      await run(cwd, [
        "node",
        cliEntry,
        "add",
        "--storage-provider",
        "s3",
        "--storage-config",
        '{"bucket":"after-gateway","region":"us-east-1"}',
        "--replace",
        "--yes",
      ]);
      expect(
        await readFile(
          nodePath.join(cwd, "chatjs/providers/storage-options.ts"),
          "utf-8"
        )
      ).toContain("after-gateway");
      const nextConfig = await readFile(
        nodePath.join(cwd, "lib/model-policy.ts"),
        "utf-8"
      );
      expect(nextConfig).toBe(previousConfig);
      await run(cwd, [
        "bun",
        "-e",
        `import assert from "node:assert/strict";
import {gatewayModelDefaults} from "./chatjs/providers/gateway-defaults";
import {agentOptions} from "./agent/options";
assert.equal(agentOptions.model,gatewayModelDefaults.defaultModel);`,
      ]);
      await run(cwd, ["bun", "run", "format"]);
      await run(cwd, ["bun", "run", "test:types"]);
    }
    const computedComposer = composer
      .replace(/[=]\s*\[/u, "= Array.from([")
      .replace(/\];\s*$/u, "]);\n");
    const computedSettings = settings.replace(
      "<nav",
      '<nav aria-label="Application settings"'
    );
    await writeFile(
      nodePath.join(cwd, "composer-controls.ts"),
      computedComposer
    );
    await writeFile(
      nodePath.join(cwd, "components/settings/settings-nav.tsx"),
      computedSettings
    );
    await run(cwd, ["node", cliEntry, "add", "deep-research", "--yes"]);
    expect(
      await readFile(nodePath.join(cwd, "composer-controls.ts"), "utf-8")
    ).toBe(computedComposer);
    expect(
      await readFile(
        nodePath.join(cwd, "components/settings/settings-nav.tsx"),
        "utf-8"
      )
    ).toBe(computedSettings);
  }, 180_000);
}

const NATIVE_SANDBOX_INSTALL_TEST_TIMEOUT_MS = 180_000;
it(
  "Docker installs and replaces Vercel through the packed CLI",
  async () => {
    const cwd = nodePath.join(root, "docker");
    await run(root, [
      "node",
      cliEntry,
      "create",
      "docker",
      "--yes",
      "--no-electron",
      "--gateway",
      "openai",
      "--sandbox-provider",
      "docker",
    ]);
    const appManifest = parsePackageJson(
      await readFile(nodePath.join(cwd, "package.json"), "utf-8")
    );
    expect(appManifest.scripts?.["dev:supervise"]).toContain(
      "scripts/dev-supervisor.mts"
    );
    await run(cwd, [
      "node",
      "--import=tsx",
      "--input-type=module",
      "-e",
      `
      import { supervise } from "./scripts/dev-supervisor.mts";
      if (typeof supervise !== "function") throw new Error("Invalid standalone supervisor");
    `,
    ]);
    await rejects(
      run(cwd, [
        "env",
        "APP_URL=https://example.invalid",
        "node",
        "--import=tsx",
        "scripts/dev-supervisor.mts",
      ]),
      /local app URL/u
    );
    expect(
      await readFile(nodePath.join(cwd, "agent/sandbox.ts"), "utf-8")
    ).toContain("DockerSandbox.environment");
    await run(cwd, ["bun", "run", "test:types"]);
    await run(cwd, [
      "node",
      cliEntry,
      "add",
      "--sandbox-provider",
      "vercel",
      "--replace",
      "--yes",
    ]);
    expect(
      await readFile(nodePath.join(cwd, "agent/sandbox.ts"), "utf-8")
    ).toContain("VercelSandbox.environment");
    await run(cwd, ["bun", "run", "test:types"]);
    await run(cwd, [
      "node",
      cliEntry,
      "add",
      "--sandbox-provider",
      "docker",
      "--replace",
      "--yes",
    ]);
    expect(
      await readFile(nodePath.join(cwd, ".env.example"), "utf-8")
    ).not.toContain("VERCEL_TOKEN");
    expect(
      await Bun.file(
        nodePath.join(cwd, "chatjs/providers/sandbox/persistent.ts")
      ).exists()
    ).toBe(false);
    await run(cwd, ["bun", "run", "test:types"]);
    await run(cwd, ["bun", "run", "lint"]);
  },
  NATIVE_SANDBOX_INSTALL_TEST_TIMEOUT_MS
);

testChatPluginSelections(root, cliEntry);
if (process.env.CHATJS_BOARD_MATRIX === "1") {
  testBoardPluginSelections(root, cliEntry);
}
testExternalPlugin(root, cliEntry);
testPortableAgent(
  root,
  cliEntry,
  `http://127.0.0.1:${registryServer.port}/eve/board-threads.json`
);
testConnectedAgent(root, cliEntry);

testFullInstallation(root, cliEntry);
