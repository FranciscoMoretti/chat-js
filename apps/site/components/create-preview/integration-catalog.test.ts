import assert from "node:assert/strict";
import { test } from "node:test";
import { parseEveCatalog } from "../../../../packages/registry/eve-catalog";
import {
  channelDirectory,
  integrationInfo,
  matchesIntegration,
} from "./integration-catalog";
import { directoryEntry } from "./integration-directory";

const nativeId = "channel/chat-sdk-whatsapp";
const catalog = parseEveCatalog({
  items: [
    {
      name: nativeId,
      title: "WhatsApp",
      description: "Business messages",
      envVars: { WHATSAPP_VERIFY_TOKEN: "" },
    },
    {
      name: "channel/slack",
      title: "Slack",
      description: "Mentions and direct messages",
    },
    { name: "channel/web" },
    {
      name: "channel/chat-sdk-new",
      meta: { eve: { docs: "/integrations/chat-sdk-new#configure" } },
    },
  ],
});

void test("project channels retain discovery metadata and use the starter's own setup", () => {
  const channels = channelDirectory(catalog, new Set());
  assert.deepEqual(
    channels.map((x) => x.id),
    [
      "channel/slack",
      "channel/teams",
      "channel/whatsapp",
      "channel/chat-sdk-new",
    ]
  );
  const [slack, teams, whatsApp, future] = channels;
  assert.ok(matchesIntegration(slack, "MENTIONS"));
  assert.ok(teams.description);
  assert.ok(matchesIntegration(whatsApp, "chat sdk"));
  assert.equal(whatsApp.description, "Business messages");
  assert.ok(whatsApp.environment.includes("REDIS_URL"));
  assert.equal(integrationInfo(whatsApp).visualId, nativeId);
  assert.equal(
    integrationInfo(future).docs,
    "https://eve.dev/integrations/chat-sdk-new#configure"
  );
});

void test("an imported adapter keeps its native ID and requirements until removed", () => {
  const rows = channelDirectory(catalog, new Set([nativeId, "channel/web"]));
  assert.ok(rows.some((x) => x.id === "channel/web"));
  const whatsapp = rows.filter((x) => x.title === "WhatsApp");
  assert.equal(whatsapp.length, 1);
  assert.equal(whatsapp[0].id, nativeId);
  assert.deepEqual(whatsapp[0].environment, ["WHATSAPP_VERIFY_TOKEN"]);
});

void test("directory labels and links are scoped to the complete registry identity", () => {
  assert.equal(
    directoryEntry("channel/linear")?.url,
    "https://eve.dev/integrations/linear-agent"
  );
  assert.equal(
    directoryEntry("connection/linear")?.url,
    "https://eve.dev/integrations/linear"
  );
  assert.equal(
    directoryEntry("instrumentation/posthog")?.url,
    "https://eve.dev/integrations/posthog-instrumentation"
  );
  assert.deepEqual(directoryEntry("connection/notion")?.badges, [
    "MCP",
    "OpenAPI",
  ]);
  assert.equal(directoryEntry("@custom/notion"), undefined);
  assert.equal(directoryEntry("connection/future"), undefined);
});

void test("guided connections use registry setup metadata and safe documentation links", () => {
  const [guided, other] = parseEveCatalog({
    items: [
      {
        name: "connection/linear",
        meta: {
          eve: { setup: { args: ["integration", "connect", "linear"] } },
        },
      },
      {
        name: "connection/new",
        meta: { eve: { setup: { args: ["other"] }, docs: "//example.org" } },
      },
    ],
  });
  assert.equal(guided.setupMethod, "connect");
  assert.match(integrationInfo(guided).setup ?? "", /Authorize/u);
  assert.equal(other.setupMethod, undefined);
  assert.equal(
    integrationInfo(other).docs,
    "https://eve.dev/docs/install-integrations"
  );
});
