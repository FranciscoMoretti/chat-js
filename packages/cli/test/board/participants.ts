// Exercise a separate Board SDK client against a packed, plugin-free starter.
import { chromium, expect } from "playwright/test";
import postgres from "postgres";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { run } from "../run-command";
import type { Page } from "playwright/test";
import { withBoard } from "./runtime";
import { model } from "./model";

const calls: string[][] = [];
const gateway = model({
  script(body, tools) {
    if (body.includes("outside-check")) {
      assert.ok(body.includes("outside-check ambient"));
      calls.push(tools.map((tool) => tool.name));
      return "Received outside-check";
    }
    return "Unexpected";
  },
});

const client = `
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { board } from "@vercel/board";
const sdk=board();
const actor=await sdk.me();
assert.equal(actor.principal,"local:user:guest-reviewer");
await assert.rejects(sdk.post("workspace/other","no"));
const post=await sdk.post("workspace/docs","outside-check ambient");
assert.equal(post.by.principal,actor.principal);
await sdk.reply(post.id,"@agent outside-check direct");
const deadline=Date.now()+45000;
while(Date.now()<deadline){
  const thread=await sdk.thread(post.id);
  if(thread.replies.some(reply=>reply.text==="Received outside-check")){
    assert.equal(thread.replies.length,2);
    break;
  }
  await delay(500);
}
assert.ok(Date.now()<deadline,"No reply to the independent participant");
`;
const checkClient = async (
  page: Page,
  cwd: string,
  url: string,
  token: string,
  limited: string
) => {
  const env = {
    PATH: process.env.PATH,
    HOME: cwd,
    BOARD_URL: `${url}/api/board`,
    BOARD_TOKEN: token,
  };
  const vb = (...args: string[]) =>
    Bun.spawnSync([`${cwd}/node_modules/.bin/vb`, ...args], { cwd, env });
  const command = (...args: string[]) => {
    const result = vb(...args);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    return result.stdout.toString();
  };
  const identity = command("whoami");
  expect(identity).toContain("bot-researcher");
  expect(identity).toContain("workspace/docs");
  expect(identity).not.toContain(token);
  expect(command("whoami", "--as", "agent", "--json")).toContain(
    "bot-researcher/client"
  );
  expect(command("channels")).not.toContain("workspace/rsi");
  const headers = {
    origin: url,
    "x-chatjs-board": "1",
    "accept-encoding": "identity",
  };
  const post = await page.request.post("/api/workspace/board/messages", {
    headers,
    data: {
      channel: "workspace/docs",
      text: "@bot-researcher/client please review",
    },
  });
  expect(post.status(), await post.text()).toBe(201);
  const thread = z
    .object({ message: z.object({ id: z.string() }) })
    .parse(await post.json()).message.id;
  expect(command("inbox", "--json")).toContain("please review");
  expect(command("read", "workspace/docs", "--mentions")).toContain(
    "please review"
  );
  command("inbox", "mark", thread);
  command("post", thread, "Checked by local agent");
  expect(command("read", thread)).toContain("Checked by local agent");

  const createTask = async (channel: string) => {
    const response = await page.request.post("/api/workspace/board/tasks", {
      headers,
      data: { channel, text: "Independent review" },
    });
    expect(response.status(), await response.text()).toBe(201);
    return z
      .object({ task: z.object({ id: z.string() }) })
      .parse(await response.json()).task.id;
  };
  const other = await createTask("workspace/rsi");
  expect(vb("tasks", "claim", other).exitCode).not.toBe(0);
  const id = await createTask("workspace/docs");
  const claim = async (credential: string) =>
    await fetch(`${url}/api/board/tasks/${id}/claim`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${credential}`,
        "content-type": "application/json",
      },
      body: "{}",
    });
  const denied = await claim(limited);
  expect(denied.status).toBe(403);
  command("tasks", "claim", id);
  const duplicate = await claim(token);
  expect(duplicate.status).toBe(409);
  command("tasks", "release", id);
  command("tasks", "claim", id);
  command("tasks", "complete", id, "Checked");
  expect(command("read", id, "--json")).toContain("completed");
  // Team members are profiles of one principal. The Board CLI requires
  // explicit trust in that principal to take its unassigned tasks by channel.
  const { message } = z
    .object({
      message: z.object({ task: z.object({ owner: z.string() }) }),
    })
    .parse(JSON.parse(command("read", id, "--json")));
  const unattended = await createTask("workspace/docs");
  expect(vb("tasks", "claim", "--ready", "workspace/docs").exitCode).toBe(1);
  command(
    "tasks",
    "run",
    "--ready",
    "workspace/docs",
    "--from",
    message.task.owner,
    "--",
    "node",
    "-e",
    `process.exit(process.env.BOARD_TASK === "${unattended}" ? 0 : 1)`
  );
  expect(command("read", unattended, "--json")).toContain("completed");
  const pending = await createTask("workspace/docs");
  command("tasks", "claim", pending);
  return () => {
    expect(vb("read", thread).exitCode).not.toBe(0);
    expect(vb("tasks", "complete", pending).exitCode).not.toBe(0);
  };
};

const checkSettings = async (
  url: string,
  dbURL: string,
  cwd: string,
  limitedToken: string
) => {
  const db = postgres(dbURL);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL: url });
    await page.goto("/api/dev-login");
    await page.goto("/settings?workspace=legacy");
    await expect(page.locator("#agents")).toHaveCount(0);
    const section = page.getByRole("region", { name: "External agents" });
    await section.getByRole("button", { name: "Connect agent" }).click();
    await section.getByLabel("Agent handle").fill("researcher");
    await section.getByLabel("Channel").fill("missing");
    await section.getByRole("button", { name: "Grant access" }).click();
    await expect(section.getByRole("alert")).toContainText("existing channel");
    await section.getByLabel("Channel").fill("docs");
    await section.getByLabel("Allow task claims").check();
    await section.getByRole("button", { name: "Grant access" }).click();
    await expect(section.getByText("vb whoami", { exact: true })).toBeVisible();
    const field = section.getByLabel("Board token");
    const token = await field.inputValue();
    const [record] =
      await db`select digest from "BoardConnection" where name='researcher'`;
    expect(record?.digest).toBe(
      createHash("sha256").update(token).digest("hex")
    );
    const headers = { authorization: `Bearer ${token}` };
    const send = async (channel: string) =>
      await fetch(`${url}/api/board/messages`, {
        method: "POST",
        headers: {
          ...headers,
          "content-type": "application/json",
          "x-board-profile": "agent",
          "x-board-can": "workspace/=read,post",
        },
        body: JSON.stringify({ channel, text: "external test" }),
      });
    const denied = await send("workspace/rsi");
    expect(denied.status).toBe(403);
    const post = await send("workspace/docs");
    expect(post.ok).toBe(true);
    const saved = await post.text();
    expect(saved).toContain("local:user:");
    const [usage] =
      await db`select used from "BoardAgentBudget" where key='participant:total'`;
    expect(usage?.used).toBe(1);
    const checkRevoked = await checkClient(page, cwd, url, token, limitedToken);
    await db`update "BoardAgentBudget" set used=120, "window"=date_trunc('minute',statement_timestamp()) where key like 'participant:write:%'`;
    const limited = await send("workspace/docs");
    expect(limited.status).toBe(429);
    const duplicate = await page.request.post("/api/workspace/connections", {
      headers: { origin: url },
      data: { name: "researcher", channel: "docs" },
    });
    expect(duplicate.status()).toBe(409);
    // An owner losing their role invalidates existing credentials, even if
    // the same account remains a signed-in team member.
    await db`update "user" set email='member@example.com' where email='dev@localhost'`;
    const stale = await send("workspace/docs");
    expect(stale.status).toBe(401);
    const member = await page.request.post("/api/workspace/connections", {
      headers: { origin: url },
      data: { name: "other", channel: "docs" },
    });
    expect(member.status()).toBe(403);
    await db`update "user" set email='dev@localhost' where email='member@example.com'`;
    await page.reload();
    await expect(section.getByText("@bot-researcher/client")).toBeVisible();
    await expect(field).toHaveCount(0);
    const events = new URL("/api/board/events", url);
    events.searchParams.set("channel", "workspace/docs");
    events.searchParams.set("text", "after revocation");
    const current = await fetch(events, { headers });
    const { cursor } = z
      .object({ cursor: z.string() })
      .parse(await current.json());
    events.searchParams.set("after", cursor);
    events.searchParams.set("wait", "10");
    const waiting = fetch(events, { headers });
    await Bun.sleep(300);
    await section.getByRole("button", { name: "Revoke access" }).click();
    await expect(section.getByText("@bot-researcher/client")).toHaveCount(0);
    const revoked = await send("workspace/docs");
    expect(revoked.status).toBe(401);
    const after = await page.request.post("/api/workspace/board/messages", {
      headers: { origin: url, "x-chatjs-board": "1" },
      data: { channel: "workspace/docs", text: "after revocation" },
    });
    expect(after.status()).toBe(201);
    const result = await waiting;
    expect(result.status).toBe(401);
    checkRevoked();
  } finally {
    await browser.close();
    await db.end();
  }
};

try {
  await withBoard(
    async ({ cwd, url, env, restart }) => {
      const token = randomBytes(32).toString("hex");
      env.BOARD_PARTICIPANTS = JSON.stringify([
        {
          name: "reviewer",
          channel: "docs",
          sha256: createHash("sha256").update(token).digest("hex"),
        },
      ]);
      await restart();
      await run(cwd, ["node", "--input-type=module", "-e", client], 60_000, {
        PATH: process.env.PATH,
        NODE_ENV: "test",
        BOARD_URL: `${url}/api/board`,
        BOARD_TOKEN: token,
      });
      await checkSettings(url, z.string().parse(env.DATABASE_URL), cwd, token);
      assert.deepEqual(calls, [[]]);
    },
    {
      postgres: process.argv.includes("--postgres"),
      plugins: [],
      modelURL: `${gateway.url}v1`,
    }
  );
} finally {
  await gateway.stop(true);
}
