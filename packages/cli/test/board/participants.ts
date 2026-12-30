// Exercise a separate Board SDK client against a packed, plugin-free starter.
import { chromium, expect } from "playwright/test";
import postgres from "postgres";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { run } from "../run-command";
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
const checkSettings = async (url: string, dbURL: string) => {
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
    await section.getByRole("button", { name: "Grant access" }).click();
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
    await expect(section.getByText("@bot-researcher")).toBeVisible();
    await expect(field).toHaveCount(0);
    await section.getByRole("button", { name: "Revoke access" }).click();
    await expect(section.getByText("@bot-researcher")).toHaveCount(0);
    const revoked = await send("workspace/docs");
    expect(revoked.status).toBe(401);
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
      await run(cwd, ["bun", "run", "board:connect", "docs"], undefined, env);
      await run(cwd, ["node", "--input-type=module", "-e", client], 60_000, {
        PATH: process.env.PATH,
        NODE_ENV: "test",
        BOARD_URL: `${url}/api/board`,
        BOARD_TOKEN: token,
      });
      await checkSettings(url, z.string().parse(env.DATABASE_URL));
      assert.deepEqual(calls, [[]]);
    },
    { plugins: [], modelURL: `${gateway.url}v1` }
  );
} finally {
  await gateway.stop(true);
}
