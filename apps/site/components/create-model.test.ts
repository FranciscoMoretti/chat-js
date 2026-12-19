import boardPackage from "../../board/package.json";
import workerPackage from "../../board/integrations/worker/package.json";
import sitePackage from "../package.json";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import { decodeAppPreset } from "../../../packages/registry/app-preset";
import { agentConfigurationSchema } from "../../../packages/registry/agent-configuration";
import { boardAgentView, withBoardAgent } from "./create-board-agent";
import {
  createCommand,
  encodeInstallationQuery,
  readInstallationSelection,
  startingInstallation,
} from "./create-model";

import { boardInstallation } from "./create-interfaces";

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

void test("Board preview and starter use the same Board version", () => {
  const version = boardPackage.dependencies["@vercel/board"];
  assert.equal(sitePackage.dependencies["@vercel/board"], version);
  assert.equal(workerPackage.dependencies["@vercel/board"], version);
});

void test("Board exports the backend and optional Search as one app preset", () => {
  const managed = commandSelection(
    createCommand(
      DEFAULT_PRESET_CONFIG,
      "base",
      boardInstallation({ gateway: "vercel" })
    )
  );
  const postgres = commandSelection(
    createCommand(
      DEFAULT_PRESET_CONFIG,
      "base",
      boardInstallation({
        backend: "postgres",
        gateway: "openai-compatible",
        plugins: [],
      })
    )
  );
  assert.equal(managed.app?.kind, "board");
  assert.equal(managed.app.backend, "managed");
  assert.equal(managed.gateway, "vercel");
  assert.deepEqual(managed.plugins, [
    "search",
    "image-viewer",
    "video-viewer",
    "attachment-uploads",
    "reactions",
    "device-notifications",
  ]);
  assert.equal(postgres.app?.kind, "board");
  assert.equal(postgres.app.backend, "postgres");
  assert.equal(postgres.gateway, "openai-compatible");
  assert.deepEqual(postgres.plugins, []);
});

void test("Board serializes supported agent settings in the app preset", () => {
  const agent = boardAgentView({
    tools: [],
    plugins: [],
    agent: agentConfigurationSchema.parse({
      model: "openai/gpt-4.1-mini",
      reasoning: "low",
      defaultTools: false,
    }),
    eve: [
      "tool/glob",
      "memory/file",
      "channel/web",
      "channel/slack",
      "tool/glob",
    ],
  });
  assert.deepEqual(agent.capabilities, ["tool/glob", "memory/file"]);
  assert.deepEqual(
    boardAgentView(withBoardAgent({ tools: [], plugins: [] }, agent)),
    agent
  );
  const selection = commandSelection(
    createCommand(
      DEFAULT_PRESET_CONFIG,
      "base",
      boardInstallation({ gateway: "vercel", agent })
    )
  );
  assert.equal(selection.app?.kind, "board");
  assert.equal(selection.agent?.model, agent.model);
  assert.equal(selection.agent?.reasoning, agent.reasoning);
  assert.equal(selection.agent?.defaultTools, false);
  assert.deepEqual(selection.eve, agent.capabilities);
});

void test("Board forwards the native appearance preset and direction", () => {
  const preset = {
    ...DEFAULT_PRESET_CONFIG,
    style: "vega",
    font: "geist",
    fontHeading: "instrument-serif",
  } as const;
  const command = createCommand(
    preset,
    "radix",
    boardInstallation({ gateway: "vercel" }),
    { rtl: true, pointer: true }
  );
  assert.ok(
    command.includes(
      `--preset ${encodePreset(preset)} --base radix --rtl --pointer`
    )
  );
});

void test("Board edits retain unavailable items and only adjust selectable defaults", () => {
  const agent = agentConfigurationSchema.parse({
    model: "test/primary",
    modelIds: ["test/secondary"],
    limits: { sessionTimeoutMs: false },
    disabledDefaultTools: ["tool/agent", "tool/web_search"],
  });
  const project = {
    ...startingInstallation,
    agent,
    eve: ["memory/file", "@acme/custom"],
    eveRegistries: { "@acme": "https://example.com/{name}.json" },
  };
  const view = boardAgentView(project);
  assert.ok(!view.capabilities.includes("@acme/custom"));
  assert.ok(!view.capabilities.includes("tool/web_search"));
  const changed = withBoardAgent(project, {
    ...view,
    reasoning: "high",
    capabilities: [
      ...view.capabilities.filter((id) => id !== "tool/web_fetch"),
      "tool/web_search",
    ],
  });
  assert.deepEqual(changed.agent, {
    ...agent,
    reasoning: "high",
    disabledDefaultTools: ["tool/web_fetch", "tool/agent"],
  });
  assert.deepEqual(changed.eve?.toSorted(), project.eve.toSorted());
  assert.deepEqual(changed.eveRegistries, project.eveRegistries);
  const next = boardAgentView(changed);
  assert.ok(next.capabilities.includes("tool/web_search"));
  assert.ok(!next.capabilities.includes("tool/web_fetch"));
});
