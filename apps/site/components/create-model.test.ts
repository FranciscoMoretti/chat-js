import { boardTemplateFiles } from "../../board/template-source";
import boardPackage from "../../board/package.json";
import workerPackage from "../../board/scaffold/integrations/factory/package.json";
import sitePackage from "../package.json";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import { decodeAppPreset } from "../../../packages/registry/app-preset";
import { agentConfigurationSchema } from "../../../packages/registry/agent-configuration";
import { uiImplementations } from "../../../packages/registry/ui-implementations";
import { encodeFactoryAgent, readFactoryAgent } from "./create-factory-agent";
import {
  createCommand,
  encodeInstallationQuery,
  readInstallationSelection,
  startingInstallation,
} from "./create-model";

import { factoryInstallation } from "./create-interfaces";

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

void test("Board preview and starter use the same Board version and preserve native UI sources", () => {
  const version = boardPackage.dependencies["@vercel/board"];
  assert.equal(sitePackage.dependencies["@vercel/board"], version);
  assert.equal(workerPackage.dependencies["@vercel/board"], version);
  const nativeTargets = new Set(uiImplementations.map(({ target }) => target));
  for (const path of boardTemplateFiles) {
    assert.ok(
      !path.startsWith("components/ui/") && !nativeTargets.has(path),
      path
    );
  }
});

void test("Factory exports the backend and optional Search as one app preset", () => {
  const managed = commandSelection(
    createCommand(
      DEFAULT_PRESET_CONFIG,
      "base",
      factoryInstallation({ gateway: "vercel" })
    )
  );
  const postgres = commandSelection(
    createCommand(
      DEFAULT_PRESET_CONFIG,
      "base",
      factoryInstallation({
        backend: "postgres",
        gateway: "openai-compatible",
        search: false,
      })
    )
  );
  assert.equal(managed.app?.kind, "board");
  assert.equal(managed.app.backend, "managed");
  assert.equal(managed.gateway, "vercel");
  assert.deepEqual(managed.plugins, ["board-search"]);
  assert.equal(postgres.app?.kind, "board");
  assert.equal(postgres.app.backend, "postgres");
  assert.equal(postgres.gateway, "openai-compatible");
  assert.deepEqual(postgres.plugins, []);
});

void test("Factory serializes supported agent settings in the app preset", () => {
  const agent = readFactoryAgent(
    JSON.stringify({
      model: "openai/gpt-4.1-mini",
      reasoning: "low",
      capabilities: [
        "tool/glob",
        "memory/file",
        "channel/web",
        "channel/slack",
        "tool/glob",
      ],
    })
  );
  assert.deepEqual(agent.capabilities, ["tool/glob", "memory/file"]);
  assert.deepEqual(readFactoryAgent(encodeFactoryAgent(agent)), agent);
  const selection = commandSelection(
    createCommand(
      DEFAULT_PRESET_CONFIG,
      "base",
      factoryInstallation({ gateway: "vercel", agent })
    )
  );
  assert.equal(selection.app?.kind, "board");
  assert.equal(selection.agent?.model, agent.model);
  assert.equal(selection.agent?.reasoning, agent.reasoning);
  assert.equal(selection.agent?.defaultTools, false);
  assert.deepEqual(selection.eve, agent.capabilities);
});

void test("Factory forwards the native appearance preset and direction", () => {
  const preset = {
    ...DEFAULT_PRESET_CONFIG,
    style: "vega",
    font: "geist",
    fontHeading: "instrument-serif",
  } as const;
  const command = createCommand(
    preset,
    "radix",
    factoryInstallation({ gateway: "vercel" }),
    { rtl: true, pointer: true }
  );
  assert.ok(
    command.includes(
      `--preset ${encodePreset(preset)} --base radix --rtl --pointer`
    )
  );
});
