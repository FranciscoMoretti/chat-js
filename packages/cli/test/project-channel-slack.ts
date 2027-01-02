// Exercise the installed channel over HTTP with Slack's real signing and event shapes.
// Only the Slack Web API transport and the model are replaced for this fixture.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { z } from "zod";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const cwd = path.resolve(process.argv[2]);
const scratch = await mkdtemp(path.join(tmpdir(), "chatjs-slack-test-"));
const signingSecret = "local-slack-signing-secret";
const timestamp = "1780000000.000001";
const outgoing: { method: string; body: Record<string, unknown> }[] = [];
const slack = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const method = new URL(request.url).pathname.split("/").at(-1) ?? "";
    const raw = await request.text();
    const body = raw.startsWith("{")
      ? z.record(z.string(), z.unknown()).parse(JSON.parse(raw))
      : Object.fromEntries(new URLSearchParams(raw));
    outgoing.push({ method, body });
    const result = {
      ok: true,
      team_id: "TLOCAL",
      user_id: "UBOT",
      bot_id: "BBOT",
      ts: "1780000000.999999",
      channel: { id: "CTHREAD", is_member: true, name: "test" },
      messages: [],
      user: {
        id: "UTEST",
        name: "tester",
        is_bot: false,
        profile: { display_name: "Tester" },
      },
    };
    return Response.json(result);
  },
});

const portProbe = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: () => new Response(),
});
const { port } = portProbe;
await portProbe.stop(true);
const url = `http://127.0.0.1:${port}/eve/v1/slack`;
const env = {
  ...process.env,
  WHATSAPP_APP_SECRET: "",
  SLACK_BOT_TOKEN: "xoxb-local-test",
  SLACK_SIGNING_SECRET: signingSecret,
  SLACK_API_BASE_URL: `${slack.url}api/`,
  NODE_ENV: "development",
};
const log = Bun.file(path.join(scratch, "worker.log"));
const waitFor = async (
  condition: () => Promise<boolean> | boolean,
  label: string
) => {
  const end = Date.now() + 60_000;
  while (Date.now() < end) {
    // eslint-disable-next-line no-await-in-loop -- Poll the worker until this observable event arrives.
    if (await condition()) {
      return;
    }
    // eslint-disable-next-line no-await-in-loop -- Each attempt should follow the previous one.
    await delay(150);
  }
  throw new Error(
    `Timed out waiting for ${label}. Slack calls: ${JSON.stringify(outgoing)}\n${await log.text()}`
  );
};
const event = async (
  text: string,
  ts: string,
  threadTs?: string,
  valid = true
) => {
  const body = JSON.stringify({
    type: "event_callback",
    team_id: "TLOCAL",
    api_app_id: "ALOCAL",
    event_id: `Ev${ts}`,
    authorizations: [
      {
        team_id: "TLOCAL",
        user_id: "UBOT",
        is_bot: true,
        is_enterprise_install: false,
      },
    ],
    event: {
      type: "app_mention",
      channel: "CTHREAD",
      user: "UTEST",
      text: `<@UBOT> ${text}`,
      ts,
      event_ts: ts,
      thread_ts: threadTs,
    },
  });
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", valid ? signingSecret : "incorrect")
    .update(`v0:${time}:${body}`)
    .digest("hex");
  return await fetch(url, {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "X-Slack-Request-Timestamp": String(time),
      "X-Slack-Signature": `v0=${signature}`,
    },
  });
};
const channelFile = path.join(cwd, "agent/channels/slack.ts");
const original = await readFile(channelFile, "utf-8");
assert.match(original, /slackChannel\(\)/u);
await writeFile(
  channelFile,
  original.replace(
    "slackChannel()",
    "slackChannel({api:{apiBaseUrl:process.env.SLACK_API_BASE_URL}})"
  )
);
await writeFile(
  path.join(cwd, "agent/agent.ts"),
  `import { mockModel } from "eve/evals";
import {defineAgent} from "eve";
export default defineAgent({ model: mockModel(({ userMessages }) => {
  const first = userMessages.some(text => text.includes("first-token"));
  const second = userMessages.some(text => text.includes("second-token"));
  return first && second ? "continued-thread" : first ? "first-reply" : "no-context";
}), modelContextWindowTokens: 10000 });`
);
const build = Bun.spawn(["bun", "run", "build"], {
  cwd,
  env,
  stdout: log,
  stderr: log,
});
assert.equal(await build.exited, 0, await log.text());
const worker = Bun.spawn(
  ["bun", "run", "start", "--host", "127.0.0.1", "--port", String(port)],
  { cwd, env, stdout: log, stderr: log, detached: true }
);
try {
  await waitFor(async () => {
    try {
      await fetch(url);
      return true;
    } catch {
      return false;
    }
  }, "EVE startup");
  const unconfigured = await fetch(url.replace("/slack", "/whatsapp"));
  assert.equal(unconfigured.status, 503);
  const invalid = await event("invalid", "1780000000.000000", timestamp, false);
  assert.ok(invalid.status >= 400);
  const first = await event("first-token", timestamp);
  assert.ok(first.ok);
  const wrote = (text: string) =>
    outgoing.some(
      ({ method, body }) =>
        ["chat.postMessage", "chat.update"].includes(method) &&
        JSON.stringify(body).includes(text)
    );
  await waitFor(() => wrote("first-reply"), "first Slack reply");
  const second = await event("second-token", "1780000001.000002", timestamp);
  assert.ok(second.ok);
  await waitFor(
    () => wrote("continued-thread"),
    "Slack follow-up with retained history"
  );
  const posted = outgoing.filter(({ method }) => method === "chat.postMessage");
  assert.ok(posted.length >= 2);
  assert.ok(posted.every(({ body }) => body.thread_ts === timestamp));
  console.log(
    "Signed Slack events continued one EVE session and posted both answers to its originating thread."
  );
} finally {
  try {
    process.kill(-worker.pid, "SIGTERM");
  } catch {
    worker.kill();
  }
  await worker.exited;
  await slack.stop(true);
  await rm(scratch, { recursive: true, force: true });
}
