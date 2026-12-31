import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import pathModule from "node:path";
import cliPackage from "../../package.json" with { type: "json" };
import { run } from "../run-command";
import { denied, providerError } from "./model";

const cli = pathModule.join(import.meta.dir, "../..");
const registry = pathModule.join(cli, "../registry");
const host = "127.0.0.1";
const secret = () => randomBytes(32).toString("hex");

const freePort = async () => {
  const listener = Bun.serve({
    hostname: host,
    port: 0,
    fetch: () => new Response(null),
  });
  const { port } = listener;
  await listener.stop(true);
  return port;
};

const defaultPlugins = (desktop: boolean) => [
  "search",
  "image-viewer",
  "video-viewer",
  "attachment-uploads",
  "reactions",
  "device-notifications",
  "feedback",
  ...(desktop ? [] : ["ai-titles", "followup-suggestions"]),
  "streamdown-math",
  "streamdown-mermaid",
  "spreadsheet-viewer",
];

const packedCli = (root: string) =>
  pathModule.join(root, "cli/node_modules/chat-js/dist/index.js");

const serveRegistry = () =>
  Bun.serve({
    hostname: host,
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (
        !/^\/(?:base\/|radix\/|ui-sdk\/|eve\/)?[a-z0-9-]+\.json$/u.test(path)
      ) {
        return new Response(null, { status: 404 });
      }
      return new Response(Bun.file(pathModule.join(registry, "dist/r", path)));
    },
  });

const install = async (
  root: string,
  env: NodeJS.ProcessEnv,
  plugins: readonly string[],
  postgres: boolean,
  eve: readonly string[],
  desktop: boolean,
  restrictAccess: boolean,
  connected: boolean
) => {
  await run(registry, ["bun", "run", "build"]);
  await run(cli, ["bun", "run", "build"]);
  await run(cli, ["bun", "pm", "pack", "--destination", root]);
  const dir = pathModule.join(root, "cli");
  await mkdir(dir);
  await writeFile(
    pathModule.join(dir, "package.json"),
    JSON.stringify({
      private: true,
      dependencies: {
        "chat-js": `file:${pathModule.join(root, `chat-js-${cliPackage.version}.tgz`)}`,
      },
    })
  );
  await run(dir, ["bun", "install"], undefined, env);
  const installation = {
    app: {
      kind: "board",
      ...(connected && { connectAgent: true }),
      backend: postgres ? "postgres" : "managed",
    },
    ...(postgres && {
      hosting: { target: "self-hosted" },
      storage: { source: "fs" },
    }),
    agent: { defaultTools: false },
    ...(restrictAccess && { restrictAccess: true }),
    ...(eve.length > 0 && { eve }),
    gateway: "openai-compatible",
    ...(desktop && { targets: ["electron"] }),
    plugins,
  };
  await run(
    root,
    [
      "node",
      packedCli(root),
      "create",
      "app",
      "--yes",
      "--installation",
      JSON.stringify(installation),
      "--",
      "--base",
      "ui-sdk",
    ],
    300_000,
    env
  );
};

export const database = async (root: string, env: NodeJS.ProcessEnv) => {
  const password = secret();
  const port = await freePort();
  const data = pathModule.join(root, "data");
  await writeFile(pathModule.join(root, "password"), password, { mode: 0o600 });
  await run(
    root,
    [
      "initdb",
      "-D",
      data,
      "-U",
      "postgres",
      "--auth=scram-sha-256",
      "--pwfile=password",
      "--no-locale",
      "-E",
      "utf-8",
    ],
    undefined,
    env
  );
  const control = async (...args: string[]) => {
    await run(root, ["pg_ctl", "-D", data, "-w", ...args], undefined, env);
  };
  try {
    await control(
      "-l",
      "postgres.log",
      "-o",
      `-h ${host} -p ${port} -k ''`,
      "start"
    );
  } catch (error) {
    console.error(await Bun.file(pathModule.join(root, "postgres.log")).text());
    throw error;
  }
  return {
    url: `postgres://postgres:${password}@${host}:${port}/postgres`,
    stop: async () => {
      await control("-m", "immediate", "stop");
    },
  };
};

const start = (cwd: string, env: NodeJS.ProcessEnv) => {
  const child = spawn(
    "bun",
    ["run", env.NODE_ENV === "production" ? "start" : "dev"],
    {
      cwd,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  // Check both native worker and web server output, including split writes.
  const check = { leaked: false };
  const overlap = Math.max(providerError.length, denied.length);
  for (const [source, target] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ] as const) {
    let tail = "";
    source.on("data", (chunk: Buffer) => {
      const output = tail + chunk.toString();
      check.leaked ||=
        output.includes(providerError) || output.includes(denied);
      tail = output.slice(-overlap);
    });
    source.pipe(target, { end: false });
  }
  const done = once(child, "exit");
  return {
    async ready() {
      const deadline = AbortSignal.timeout(120_000);
      const wait = async () => {
        // Poll sequentially until both listeners are ready.
        // oxlint-disable eslint/no-await-in-loop
        while (!deadline.aborted) {
          try {
            const health = await fetch(
              `http://${host}:${env.WORKER_PORT}/eve/v1/health`,
              { signal: AbortSignal.timeout(3000) }
            );
            const me = await fetch(`${env.APP_URL}/api/board/me`, {
              headers: { authorization: `Bearer ${env.BOARD_SECRET}` },
              signal: AbortSignal.timeout(10_000),
            });
            if (health.ok && me.ok) {
              return;
            }
          } catch {
            // The web server and worker start independently.
          }
          await Bun.sleep(500);
        }
        // oxlint-enable eslint/no-await-in-loop
        throw new Error("Board or worker did not become ready");
      };
      await Promise.race([
        wait(),
        done.then(([code]) => {
          throw new Error(`Board exited before startup with code ${code}`);
        }),
      ]);
    },
    async stop() {
      if (child.pid !== undefined && child.pid > 0 && child.exitCode === null) {
        process.kill(-child.pid, "SIGTERM");
        const stopped = await Promise.race([
          done,
          once(AbortSignal.timeout(15_000), "abort").then(() => null),
        ]);
        if (stopped === null) {
          process.kill(-child.pid, "SIGKILL");
          throw new Error("Board did not exit after SIGTERM");
        }
        await Promise.all(
          [
            env.APP_URL,
            ...(env.EVE_INTERNAL_ORIGIN === undefined
              ? [`http://${host}:${env.WORKER_PORT}`]
              : []),
          ].map(async (origin) => {
            if (origin === undefined) {
              throw new Error("Missing server origin");
            }
            const server = await fetch(origin, {
              signal: AbortSignal.timeout(1000),
            }).catch(() => null);
            if (server) {
              throw new Error(`Board left a server running at ${origin}`);
            }
          })
        );
      }
      if (check.leaked) {
        throw new Error(
          "Provider error exposed the prompt or upstream response in server logs"
        );
      }
    },
  };
};

export interface InstalledBoard {
  cwd: string;
  url: string;
  env: NodeJS.ProcessEnv;
  restart: (
    mode?: "development" | "production",
    change?: { command: "add" | "remove"; plugins: string[] }
  ) => Promise<void>;
}

export const withBoard = async (
  test: (board: InstalledBoard) => Promise<void>,
  {
    personal = false,
    restrictAccess = false,
    desktop = false,
    plugins = defaultPlugins(desktop),
    postgres = false,
    modelURL = "http://127.0.0.1:1/v1",
    eve = [],
    connect,
  }: {
    connect?: (
      root: string,
      cli: string,
      base: NodeJS.ProcessEnv,
      board: NodeJS.ProcessEnv
    ) => Promise<() => Promise<void>>;
    personal?: boolean;
    restrictAccess?: boolean;
    desktop?: boolean;
    plugins?: readonly string[];
    postgres?: boolean;
    modelURL?: string;
    eve?: readonly string[];
  } = {}
) => {
  const root = await mkdtemp(pathModule.join(tmpdir(), "chatjs-board-"));
  const cwd = pathModule.join(root, "app");
  const base: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    NODE_ENV: "development",
    LC_ALL: "C",
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    NEXT_TELEMETRY_DISABLED: "1",
  };
  // The generated app saves this address for subsequent installs.
  const server = serveRegistry();
  const registryEnv = {
    ...base,
    CHATJS_REGISTRY_URL: `${server.url}{name}.json`,
    CHATJS_EVE_REGISTRY_URL: `${server.url}eve/{name}.json`,
  };
  try {
    await install(
      root,
      registryEnv,
      plugins,
      postgres,
      eve,
      desktop,
      restrictAccess,
      !!connect
    );
    const pg = await database(root, base);
    let stopRemote: (() => Promise<void>) | undefined;
    try {
      const url = `http://${host}:${await freePort()}`;
      const port = await freePort();
      const config = {
        AUTH_SECRET: secret(),
        ...(!connect && {
          EVE_GATEWAY_SECRET: secret(),
          WORKFLOW_POSTGRES_URL: pg.url,
          AGENT_MODEL: "gpt-5-mini",
          OPENAI_COMPATIBLE_BASE_URL: modelURL,
          OPENAI_COMPATIBLE_API_KEY: "fixture",
        }),
        BOARD_SECRET: secret(),
        BOARD_WORKER_SECRET: secret(),
        AUTH_GITHUB_ID: "fixture",
        AUTH_GITHUB_SECRET: "fixture",
        DATABASE_URL: pg.url,
        APP_URL: url,
        WORKER_PORT: String(port),
        ...(connect && { EVE_INTERNAL_ORIGIN: `http://${host}:${port}` }),
        BOARD_LOCAL: postgres ? "0" : "1",
        ...(restrictAccess && {
          AUTH_ALLOWED_DOMAINS: "company.example",
          AUTH_ALLOWED_EMAILS: "alex@example.test",
        }),
        BOARD_OWNER_EMAIL: personal ? "" : "dev@localhost",
        BOARD_MEMBER_EMAILS: personal ? "" : "member@example.com",
      };
      await writeFile(
        pathModule.join(cwd, ".env.local"),
        `${Object.entries(config)
          .map(([key, value]) => `${key}=${value}`)
          .join("\n")}\n`
      );
      const env = { ...base, ...config };
      await run(cwd, ["bun", "run", "setup"], undefined, env);
      stopRemote = await connect?.(root, packedCli(root), registryEnv, env);
      let app = start(cwd, env);
      try {
        await app.ready();
        await test({
          cwd,
          url,
          env,
          async restart(mode, change) {
            await app.stop();
            if (change) {
              const cliArgs = ["node", packedCli(root)];
              await run(
                cwd,
                [...cliArgs, change.command, ...change.plugins, "--yes"],
                undefined,
                registryEnv
              );
              await run(cwd, [...cliArgs, "sync"], undefined, registryEnv);
            }
            const nextEnv = { ...env, NODE_ENV: mode ?? "development" };
            if (mode === "production") {
              await run(cwd, ["bun", "run", "board:build"], 480_000, nextEnv);
            }
            app = start(cwd, nextEnv);
            await app.ready();
          },
        });
      } finally {
        await app.stop();
      }
    } finally {
      await stopRemote?.();
      await pg.stop();
    }
  } finally {
    await server.stop(true);
    // Use Node for large Next build trees. Bun's recursive rm can raise EFAULT
    // on macOS after shutdown and mask a failing browser assertion.
    await run(tmpdir(), [
      "node",
      "-e",
      'require("node:fs").rmSync(process.argv[1], { recursive: true, force: true, maxRetries: 3 })',
      root,
    ]);
  }
};
