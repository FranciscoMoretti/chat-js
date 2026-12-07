import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import { decodeAppPreset } from "../../../packages/registry/app-preset";
import { agentConfigurationSchema } from "../../../packages/registry/agent-configuration";
import { uiImplementations } from "../../../packages/registry/ui-implementations";
import board from "../public/create/factory/factory-board.json";
import worker from "../public/create/factory/factory-worker.json";
import agentRegistry from "../public/create/factory/factory-agent.json";
import factoryViewers from "../public/create/factory/factory-shared-ui.json";
import { defaultFactoryPlugins } from "./create-interfaces";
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

void test("Factory registry overlays preserve native primitives and feature variants", () => {
  assert.deepEqual(factoryViewers.files, []);
  const nativeTargets = new Set(uiImplementations.map(({ target }) => target));
  for (const item of [board, worker, agentRegistry]) {
    for (const { target } of item.files) {
      const file = target.replace(/^~\//u, "");
      assert.ok(
        !file.startsWith("components/ui/") && !nativeTargets.has(file),
        `${item.name} overwrites native UI source ${file}`
      );
    }
  }
});

void test("Factory exports the Board scaffold with its selected options", () => {
  const origin = "https://www.chatjs.dev";
  const noSearch = createFactoryCommand({
    origin,
    options: { ...defaultFactoryPlugins, "board-search": false },
  });
  const viewers = createFactoryCommand({
    origin,
    backend: "postgres",
    gateway: "openai-compatible",
    options: {
      ...defaultFactoryPlugins,
      "image-viewer": false,
      "video-viewer": true,
    },
  });
  assert.equal(commandSelection(noSearch).gateway, "vercel");
  assert.equal(commandSelection(viewers).gateway, "openai-compatible");
  assert.deepEqual(commandSelection(noSearch).plugins, []);
  assert.deepEqual(commandSelection(viewers).plugins, ["board-search"]);
  assert.match(
    noSearch,
    /install-factory\.mts --board-backend managed --fonts/u
  );
  assert.match(
    viewers,
    /install-factory\.mts --board-backend postgres --no-image-viewer --video-viewer --fonts/u
  );
  assert.match(
    viewers,
    /https:\/\/www\.chatjs\.dev\/create\/factory\/factory-board\.json/u
  );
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
  const options = defaultFactoryPlugins;
  const command = createFactoryCommand({ origin, options, agent });
  assert.ok(command.endsWith(`--agent '${encodeFactoryAgent(agent)}'`));
  assert.ok(command.includes("/create/factory/factory-agent.json"));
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
    options: defaultFactoryPlugins,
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
  assert.ok(command.includes(`"body":"@fontsource-variable/geist"`));
  assert.ok(command.includes(`"heading":"@fontsource/instrument-serif"`));
});
