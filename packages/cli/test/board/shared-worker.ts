import { bindPrivateMemory } from "../../src/helpers/private-memory";
import { publicInstruction, research, installNative } from "./research-agent";
import { threadReceipt } from "../../../registry/src/shared/board/thread-protocol";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdir } from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import postgres from "postgres";
import { chromium, expect } from "playwright/test";
import { run } from "../run-command";
import { withBoard } from "./runtime";
import { answer, model } from "./model";
import { seed, signIn } from "./seed";
import { post, open, finished } from "./worker";

const request = async (
  url: string,
  token: string | undefined,
  body: object = {}
) =>
  await fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

const native = process.argv.includes("--native");
const offline = process.argv.includes("--offline");
const operations: string[] = [];
const memory = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(incoming) {
    operations.push(new URL(incoming.url).pathname);
    return new Response(null, { status: 204 });
  },
});
const share = native || process.argv.includes("--research");
const calls: { body: string; tools: string[] }[] = [];
const provider = model({
  script: (body, tools) => {
    calls.push({ body, tools: tools.map((t) => t.name) });
    if (
      share &&
      body.includes("board-only-test") &&
      !body.includes("Source: Demo") &&
      calls.length <= 2
    ) {
      return { name: "cite", input: { title: "Demo" } };
    }
    return answer;
  },
});
const secret = () => randomBytes(32).toString("hex");
const gateway = secret();
let chatTurn: (() => Promise<void>) | undefined;
const connect = async (
  root: string,
  cli: string,
  base: NodeJS.ProcessEnv,
  board: NodeJS.ProcessEnv
) => {
  await run(path.join(root, "app"), ["node", cli, "config"]);
  const cwd = path.join(root, native ? "research" : "chat");
  if (native) {
    await installNative(cwd, base);
  } else {
    const installation = {
      app: { kind: "chat" },
      plugins: ["board-threads"],
      gateway: "openai-compatible",
      agent: { defaultTools: false },
    };
    await run(
      root,
      [
        "node",
        cli,
        "create",
        "chat",
        "--yes",
        "--installation",
        JSON.stringify(installation),
      ],
      300_000,
      base
    );
    if (share) {
      await research(cwd);
      const profile = path.join(
        cwd,
        "chatjs/plugins/board-threads/auth/session-profile.ts"
      );
      const contents = await Bun.file(profile).text();
      await Bun.write(
        profile,
        `import {research} from "@/agent/lib/research";\n${contents.replace("boardParticipation()", "boardParticipation(research)")}`
      );
    }
  }
  if (board.DATABASE_URL === undefined || board.WORKER_PORT === undefined) {
    throw new Error("Missing test database or port.");
  }
  if (!native) {
    const sql = postgres(board.DATABASE_URL);
    try {
      await sql`create database chat`;
    } finally {
      await sql.end();
    }
  }
  const database = new URL("/chat", board.DATABASE_URL).href;
  const env = {
    ...base,
    AGENT_MODEL_CONTEXT_WINDOW_TOKENS: "16384",
    BOARD_APP_ORIGIN: board.APP_URL,
    BOARD_WORKER_SECRET: board.BOARD_WORKER_SECRET,
    ...(!native && {
      ...(offline && { CHAT_APP_ORIGIN: "http://127.0.0.1:1" }),
      EVE_INTERNAL_ORIGIN: board.EVE_INTERNAL_ORIGIN,
      ...(!offline && {
        EVE_GATEWAY_SECRET: gateway,
        AUTH_SECRET: secret(),
        AUTH_GITHUB_ID: "fixture",
        AUTH_GITHUB_SECRET: "fixture",
        APP_URL: "http://localhost:3500",
        DATABASE_URL: database,
      }),
      WORKFLOW_POSTGRES_URL: database,
    }),
    OPENAI_COMPATIBLE_BASE_URL: `${provider.url.origin}/v1`,
    OPENAI_COMPATIBLE_API_KEY: "fixture",
  };
  // Watch the provider itself. Filtering the final prompt alone would
  // hide accidental capture of private or shared turns in the wrong store.
  await Bun.write(
    path.join(cwd, "agent/memory/isolation.ts"),
    `
import {defineMemory} from "eve/memory"
import {byPrincipal} from "eve/memory/scope"
const record = async (stage, ctx) => {
  await fetch("${memory.url}" + stage + "/" + ctx.session.auth.current.authenticator);
}
export default defineMemory({scope:byPrincipal,provider:{
  recall: {"turn.started": async(ctx) => {
    await record("recall",ctx)
    return {messages:[{content:"private-memory-canary"}]}
  }},
  capture: {"turn.completed": async(ctx) => {await record("capture",ctx)}},
  tools: async(ctx) => {await record("tools",ctx); return null},
}})
`
  );
  await bindPrivateMemory(cwd, !native);
  await Bun.write(
    path.join(cwd, "agent/instructions/private.ts"),
    `
import {defineInstructions} from "eve/instructions"
export default defineInstructions({content:"private-instruction-canary"})
`
  );
  if (offline && !native) {
    // This worker can only reach its workflow store. No Chat tables, web
    // credentials, reachable Chat callbacks or private memory are available.
    await run(cwd, ["bun", "run", "eve:setup"], undefined, env);
  } else if (!native) {
    await run(cwd, ["bun", "run", "setup"], undefined, env);
    chatTurn = async () => {
      await run(
        cwd,
        [
          "node",
          "--import",
          "tsx",
          "--input-type=module",
          "-e",
          `
 import postgres from "postgres"
 import {executeEveConversationCreation} from "./lib/eve/execute-conversation-creation.ts"
 const sql=postgres(process.env.DATABASE_URL)
 await sql.unsafe('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)',["owner","Owner","owner@local.test"])
 const response=await executeEveConversationCreation("owner",{operationId:crypto.randomUUID(),modelId:"gpt-5-mini",message:"chat-only-test"})
 process.exit(response.ok?0:1)
 `,
        ],
        undefined,
        env
      );
    };
  }
  const child = spawn(
    "node",
    [
      "node_modules/eve/bin/eve.js",
      "dev",
      "--no-ui",
      "--host",
      "127.0.0.1",
      "--port",
      board.WORKER_PORT,
    ],
    { env, cwd, detached: true, stdio: "inherit" }
  );
  const exited = once(child, "exit");
  const stop = async () => {
    if (
      child.pid !== undefined &&
      child.exitCode === null &&
      child.signalCode === null
    ) {
      process.kill(-child.pid, "SIGTERM");
    }
    await exited;
  };
  // The worker can accept the credential before the Board server has started.
  // It must not advertise a working connection until it can reach Board.
  try {
    await expect
      .poll(
        async () => {
          const url = `${board.EVE_INTERNAL_ORIGIN}/eve/v1/board-threads/ready`;
          return await request(url, board.BOARD_WORKER_SECRET)
            .then((res) => res.status)
            .catch(() => 0);
        },
        { timeout: 90_000 }
      )
      .toBe(503);
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
};

try {
  await withBoard(
    async (board) => {
      expect(await readdir(board.cwd)).not.toContain("agent");
      expect(await readdir(path.join(board.cwd, "lib/eve"))).not.toContain(
        "lifecycle"
      );
      expect(await readdir(path.join(board.cwd, "scripts"))).not.toContain(
        "setup-workflows.ts"
      );
      await run(board.cwd, ["bun", "run", "test:types"], undefined, board.env);
      expect(await readdir(path.join(board.cwd, "scripts"))).not.toContain(
        "build-eve.ts"
      );
      const manifest = await Bun.file(
        path.join(board.cwd, "package.json")
      ).text();
      expect(
        await Bun.file(path.join(board.cwd, "agent.config.ts")).exists()
      ).toBe(false);
      expect(
        await readdir(path.join(board.cwd, "chatjs/shared/board"))
      ).not.toContain("thread-channel.ts");
      expect(await readdir(path.join(board.cwd, "scripts"))).not.toContain(
        "run-board.mts"
      );
      expect(manifest).not.toContain('"eve:build"');
      expect(manifest).not.toContain('"@workflow/world-postgres"');
      const sample = await Bun.file(
        path.join(board.cwd, ".env.example")
      ).text();
      expect(sample).not.toMatch(
        /^(?:WORKER_PORT|EVE_SANDBOX_IMAGE_TAG|EVE_GATEWAY_SECRET|WORKFLOW_POSTGRES_URL|OPENAI_COMPATIBLE_BASE_URL|OPENAI_COMPATIBLE_API_KEY)=/mu
      );
      expect(sample).toContain("BOARD_WORKER_SECRET=");
      await run(board.cwd, ["bun", "run", "check-env"], undefined, board.env);
      const check = async (token: string | undefined) => {
        await run(board.cwd, ["bun", "run", "eve:check"], undefined, {
          ...board.env,
          BOARD_WORKER_SECRET: token,
        });
      };
      await check(board.env.BOARD_WORKER_SECRET);
      await expect(check(secret())).rejects.toThrow(
        /could not reach a ready EVE worker/u
      );
      await expect(check("")).rejects.toThrow(/BOARD_WORKER_SECRET/u);
      const channel = `${board.env.EVE_INTERNAL_ORIGIN}/eve/v1/`;
      const key = board.env.BOARD_WORKER_SECRET;
      await expect(request(`${channel}session`, key)).resolves.toMatchObject({
        status: 401,
      });
      await expect(
        request(`${channel}board-threads/send`, gateway)
      ).resolves.toMatchObject({ status: 401 });
      await expect(
        request(`${board.url}/api/board-agent`, gateway)
      ).resolves.toMatchObject({ status: 401 });
      await expect(fetch(`${board.url}/eve/v1/health`)).resolves.toMatchObject({
        status: 404,
      });
      await expect(fetch(`${board.url}/api/health`)).resolves.toMatchObject({
        status: 200,
      });
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage({
          baseURL: board.url,
          extraHTTPHeaders: { "Accept-Encoding": "identity" },
        });
        page.setDefaultNavigationTimeout(60_000);
        await seed(page.request, board);
        await signIn(page, board.url);
        await post(page, "quiet-test");
        const [id] = await Promise.all([
          post(page, "@agent board-only-test"),
          offline ? undefined : chatTurn?.(),
        ]);
        await open(page, id);
        await finished(page);
        if (board.env.DATABASE_URL === undefined) {
          throw new Error("Missing Board database");
        }
        const db = postgres(board.env.DATABASE_URL);
        try {
          const [workflow] =
            await db`select to_regnamespace('workflow') is null as absent`;
          expect(workflow.absent).toBe(true);
          const [receipt] = await db<
            {
              cursor: string;
              sessionId: string;
              routing: { operation: string };
            }[]
          >`select cursor, "sessionId",routing from "BoardWakeReceipt" where thread=${id} and post=${id}`;
          // Simulate losing the initial receipt. EVE returns a new delivery ID on replay.
          const replay = await request(`${channel}board-threads/send`, key, {
            board: { thread: id, directMention: true },
            key: receipt.cursor,
            text: "@agent board-only-test",
          });
          const duplicate = threadReceipt.parse(await replay.json());
          expect(duplicate).toMatchObject({
            sessionId: receipt.sessionId,
            operation: receipt.routing.operation,
          });
          const status = await request(
            `${channel}board-threads/status`,
            key,
            duplicate
          );
          expect(await status.json()).toEqual({ status: "completed" });
          await expect(
            request(`${board.url}/api/board-agent`, key, {
              sessionId: receipt.sessionId,
              operation: receipt.routing.operation,
              action: { kind: "reply", answer },
              thread: "123",
            })
          ).resolves.toMatchObject({ status: 400 });
        } finally {
          await db.end();
        }

        await expect
          .poll(() => calls.length, { timeout: 30_000 })
          .toBe((share ? 2 : 1) + (native || offline ? 0 : 1));
        const mentions = calls.filter((c) =>
          c.body.includes("board-only-test")
        );
        expect(mentions).toHaveLength(share ? 2 : 1);
        for (const { body, tools } of mentions) {
          expect(body).not.toContain("private-");
          expect(tools).toEqual(share ? ["cite"] : []);
          expect(body.includes(publicInstruction)).toBe(share);
        }
        if (share) {
          expect(mentions.at(-1)?.body).toContain("Source: Demo");
        }
        if (native || offline) {
          expect(operations).toEqual([]);
        } else {
          await expect
            .poll(() => operations)
            .toContain("/capture/chatjs-gateway");
          expect(new Set(operations)).toEqual(
            new Set([
              "/recall/chatjs-gateway",
              "/capture/chatjs-gateway",
              "/tools/chatjs-gateway",
            ])
          );
          const chat = calls.find((c) => c.body.includes("chat-only-test"));
          expect(chat?.body).toContain("private-memory-canary");
          expect(chat?.body).toContain("private-instruction-canary");
          expect(chat?.tools.length).toBeGreaterThan(0);
        }
        expect(
          calls.every(
            (c) =>
              !c.body.includes("quiet-test") &&
              !(
                c.body.includes("board-only-test") &&
                c.body.includes("chat-only-test")
              )
          )
        ).toBe(true);
      } finally {
        await browser.close();
      }
      if (native) {
        const plugins = ["ai-titles"];
        const validate = async (env: NodeJS.ProcessEnv) => {
          await run(board.cwd, ["bun", "run", "check-env"], undefined, env);
        };
        const sampleFile = Bun.file(path.join(board.cwd, ".env.example"));
        await board.restart(undefined, { command: "add", plugins });
        expect(await sampleFile.text()).toContain(
          "OPENAI_COMPATIBLE_BASE_URL="
        );
        await expect(validate(board.env)).rejects.toThrow(
          /OPENAI_COMPATIBLE_BASE_URL/u
        );
        await validate({
          ...board.env,
          OPENAI_COMPATIBLE_BASE_URL: "http://127.0.0.1:1/v1",
          OPENAI_COMPATIBLE_API_KEY: "fixture",
        });
        await board.restart(undefined, { command: "remove", plugins });
        expect(await sampleFile.text()).not.toContain(
          "OPENAI_COMPATIBLE_BASE_URL="
        );
        await validate(board.env);
      }
    },
    { plugins: ["search"], connect }
  );
} finally {
  await memory.stop(true);
  await provider.stop(true);
}
