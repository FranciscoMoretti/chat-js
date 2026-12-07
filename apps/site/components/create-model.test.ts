import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import { decodeAppPreset } from "../../../packages/registry/app-preset";
import { agentConfigurationSchema } from "../../../packages/registry/agent-configuration";
import { uiImplementations } from "../../../packages/registry/ui-implementations";
import board from "../public/create/factory/factory-board.json";
import worker from "../public/create/factory/factory-worker.json";
import agentRegistry from "../public/create/factory/factory-agent.json";
import { encodeFactoryAgent, readFactoryAgent } from "./create-factory-agent";
import {
  createCommand,
  createFactoryCommand,
  encodeInstallationQuery,
  readInstallationSelection,
  startingInstallation,
} from "./create-model";

const gateways = [{ id: "vercel", title: "Vercel" }];
const storage = [
  { id: "vercel-blob", title: "Blob" },
  {
    id: "s3",
    title: "S3",
    fields: [{ key: "bucket", label: "bucket", type: "text" as const }],
  },
];

void test("Create exports the same authored agent through URLs and shell commands", () => {
  const selection = {
    ...startingInstallation,
    agent: agentConfigurationSchema.parse({
      model: "test/model",
    }),
    storage: { source: "s3", options: { bucket: "team files" } },
  };
  assert.deepEqual(
    readInstallationSelection(
      new URLSearchParams(encodeInstallationQuery(selection)),
      gateways,
      storage
    ),
    selection
  );
  const command = createCommand(DEFAULT_PRESET_CONFIG, "base", selection);
  const encoded = /--app-preset (?<code>agent1_[A-Za-z0-9_-]+)/u.exec(command)
    ?.groups?.code;
  assert.ok(encoded !== undefined);
  assert.deepEqual(decodeAppPreset(encoded ?? ""), selection);
  assert.ok(!command.includes("--storage-config"));
});

void test("empty, invalid and unknown selections remain explicit", () => {
  assert.deepEqual(
    readInstallationSelection(new URLSearchParams(), gateways, storage),
    startingInstallation
  );
  assert.equal(
    readInstallationSelection(
      new URLSearchParams({ app: "a9p" }),
      gateways,
      storage
    ),
    null
  );
  const custom = { ...startingInstallation, tools: ["@custom/tool"] };
  assert.deepEqual(
    readInstallationSelection(
      new URLSearchParams(encodeInstallationQuery(custom)),
      gateways,
      storage
    ),
    custom
  );
  const invalid = {
    ...startingInstallation,
    storage: { source: "s3", options: { secretAccessKey: "not-public" } },
  };
  assert.equal(
    readInstallationSelection(
      new URLSearchParams(encodeInstallationQuery(invalid)),
      gateways,
      storage
    ),
    null
  );
});

const commandSelection = (command: string) =>
  decodeAppPreset(
    /--app-preset (?<code>agent1_[A-Za-z0-9_-]+)/u.exec(command)?.groups
      ?.code ?? ""
  );

void test("Factory overlays preserve the scaffold's native UI sources", () => {
  const nativeTargets = new Set(uiImplementations.map(({ target }) => target));
  for (const item of [board, worker, agentRegistry]) {
    for (const { path } of item.files) {
      assert.ok(
        !path.startsWith("components/ui/") && !nativeTargets.has(path),
        path
      );
    }
  }
});

void test("Factory exports the shared Board UI and selected backend", () => {
  const origin = "https://www.chatjs.dev";
  const managed = createFactoryCommand({ origin });
  const postgres = createFactoryCommand({
    origin,
    backend: "postgres",
    gateway: "openai-compatible",
  });
  assert.equal(commandSelection(managed).gateway, "vercel");
  assert.equal(commandSelection(postgres).gateway, "openai-compatible");
  assert.match(managed, /install-factory\.mts --board-backend managed$/u);
  assert.match(postgres, /install-factory\.mts --board-backend postgres$/u);
  const registry = [
    ...postgres.matchAll(
      /\/create\/factory\/registry\/(?<revision>[a-f0-9]{64})\/(?<name>[a-z-]+)\.json/gu
    ),
  ];
  assert.deepEqual(
    registry.map(({ groups }) => groups?.name),
    ["factory-board", "factory-worker", "factory-agent"]
  );
  assert.equal(new Set(registry.map(({ groups }) => groups?.revision)).size, 1);
  assert.ok(!postgres.includes("factory-shared-ui.json"));
});

void test("Factory serializes only supported agent settings into the worker command", () => {
  const agent = readFactoryAgent(
    JSON.stringify({
      model: "openai/gpt-4.1-mini",
      reasoning: "low",
      capabilities: ["tool/glob", "memory/file", "channel/web", "tool/glob"],
    })
  );
  assert.deepEqual(agent.capabilities, ["tool/glob", "memory/file"]);
  assert.deepEqual(readFactoryAgent(encodeFactoryAgent(agent)), agent);

  const origin = "https://www.chatjs.dev";
  const command = createFactoryCommand({ origin, agent });
  assert.ok(command.endsWith(`--agent '${encodeFactoryAgent(agent)}'`));
  assert.match(
    command,
    /\/create\/factory\/registry\/[a-f0-9]{64}\/factory-agent\.json/u
  );
});

void test("Factory forwards the native appearance preset and direction", () => {
  const preset = {
    ...DEFAULT_PRESET_CONFIG,
    style: "vega",
    font: "geist",
    fontHeading: "instrument-serif",
  } as const;
  const command = createFactoryCommand({
    origin: "https://www.chatjs.dev",
    preset,
    base: "radix",
    rtl: true,
    pointer: true,
  });
  assert.ok(
    command.includes(
      `--preset ${encodePreset(preset)} --base radix --rtl --pointer`
    )
  );
});
