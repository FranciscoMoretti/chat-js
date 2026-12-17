import { createHmac } from "node:crypto";
import { expect, test } from "bun:test";
import { createGitHubAdapter } from "@chat-adapter/github";
import { verifySlackRequest } from "@chat-adapter/slack/webhook";
import { directWebhook } from "../integrations/factory/lib/board/webhook";

const secret = "fixture-signing-secret";
const digest = (text: string) =>
  createHmac("sha256", secret).update(text).digest("hex");
const body = JSON.stringify({ zen: "Fixture only" });
const request = (
  provider: string,
  headers: Record<string, string>,
  data = body
) =>
  new Request(`https://board.example.org/api/board/webhooks/${provider}`, {
    method: "POST",
    body: data,
    headers,
  });

test("direct GitHub ingress preserves signature verification and stabilizes the inbox key on redelivery", async () => {
  const adapter = createGitHubAdapter({ webhookSecret: secret, token: "test" });
  const delivery = async (id: string, data = body) => {
    const normalized = await directWebhook(
      request(
        "github",
        {
          "x-hub-signature-256": `sha256=${digest(body)}`,
          "x-github-event": "ping",
          "x-github-delivery": id,
        },
        data
      )
    );
    if (normalized instanceof Response) {
      throw new TypeError("Unexpected early rejection");
    }
    const key = normalized.headers.get("x-github-delivery");
    const response = await adapter.handleWebhook(normalized);
    return { key, status: response.status };
  };
  const first = await delivery("original");
  expect(first.status).toBe(200);
  expect(first.key).toMatch(/^[a-f0-9]{64}$/u);
  expect(await delivery("retry")).toEqual(first);
  expect(await delivery("original", "changed")).toMatchObject({ status: 401 });
  expect(await directWebhook(request("github", {}))).toMatchObject({
    status: 401,
  });
});

test("the Slack adapter rejects a signed stale request and direct webhook bodies stay bounded", async () => {
  const timestamp = 1_700_000_000;
  const headers = {
    "x-slack-signature": `v0=${digest(`v0:${timestamp}:${body}`)}`,
    "x-slack-request-timestamp": String(timestamp),
  };
  const normalized = await directWebhook(request("slack", headers));
  if (normalized instanceof Response) {
    throw new TypeError("Unexpected early rejection");
  }
  const verify = async (seconds: number) =>
    await verifySlackRequest(normalized.clone(), {
      signingSecret: secret,
      now: () => (timestamp + seconds) * 1000,
    });
  expect(await verify(0)).toBe(body);
  expect(verify(301)).rejects.toThrow("too old");
  expect(
    await directWebhook(request("slack", headers, "x".repeat(1024 * 1024 + 1)))
  ).toMatchObject({ status: 413 });
});
