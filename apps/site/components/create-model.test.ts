import boardPackage from "../../board/package.json";
import sitePackage from "../package.json";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import { decodeAppPreset } from "../../../packages/registry/app-preset";
import { agentConfigurationSchema } from "../../../packages/registry/agent-configuration";
import { selectApplication } from "../../../packages/registry/project-configuration";
import { resolveAgentCapabilities } from "../../../packages/registry/agent-capabilities";
import {
  createCommand,
  encodeInstallationQuery,
  readInstallationSelection,
  startingInstallation,
} from "./create-model";

const board = selectApplication(startingInstallation, "board").selection;

void test("Create never exports a restricted installation to an incompatible CLI", () => {
  for (const selection of [startingInstallation, board]) {
    assert.equal(
      createCommand(DEFAULT_PRESET_CONFIG, "base", {
        ...selection,
        restrictAccess: false,
      }),
      createCommand(DEFAULT_PRESET_CONFIG, "base", selection)
    );
    const command = () =>
      createCommand(DEFAULT_PRESET_CONFIG, "base", {
        ...selection,
        restrictAccess: true,
      });
    if (sitePackage.config.publishedCliSupportsRestrictedAccess) {
      const code = command().split("--app-preset ")[1]?.split(" ")[0];
      assert.ok(code);
      assert.equal(decodeAppPreset(code).restrictAccess, true);
    } else {
      assert.throws(command, /cannot create a restricted app/u);
    }
  }
});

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
});

void test("Board exports the backend and optional Search as one app preset", () => {
  const managed = commandSelection(
    createCommand(DEFAULT_PRESET_CONFIG, "base", board)
  );
  const postgres = commandSelection(
    createCommand(DEFAULT_PRESET_CONFIG, "base", {
      ...board,
      app: { kind: "board", backend: "postgres" },
      gateway: "openai-compatible",
      plugins: [],
    })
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
  const { selection: project } = selectApplication(
    {
      tools: [],
      plugins: [],
      agent: agentConfigurationSchema.parse({
        model: "openai/gpt-4.1-mini",
        reasoning: "low",
        defaultTools: false,
      }),
      eve: ["tool/glob", "memory/file", "channel/web", "tool/glob"],
      channels: ["slack"],
    },
    "board"
  );
  assert.deepEqual(project.eve, ["tool/glob", "memory/file"]);
  const selection = commandSelection(
    createCommand(DEFAULT_PRESET_CONFIG, "base", project)
  );
  assert.equal(selection.app?.kind, "board");
  assert.equal(selection.agent?.model, project.agent?.model);
  assert.equal(selection.agent?.reasoning, project.agent?.reasoning);
  assert.equal(selection.agent?.defaultTools, false);
  assert.deepEqual(selection.eve, project.eve);
});

void test("Board forwards the native appearance preset and direction", () => {
  const preset = {
    ...DEFAULT_PRESET_CONFIG,
    style: "vega",
    font: "geist",
    fontHeading: "instrument-serif",
  } as const;
  const command = createCommand(preset, "radix", board, {
    rtl: true,
    pointer: true,
  });
  assert.ok(
    command.includes(
      `--preset ${encodePreset(preset)} --base radix --rtl --pointer`
    )
  );
});

void test("Board edits retain unavailable items and only adjust selectable defaults", () => {
  const agent = agentConfigurationSchema.parse({
    model: "test/primary",
    limits: { sessionTimeoutMs: false },
    disabledDefaultTools: ["tool/agent", "tool/web_search"],
  });
  const project = {
    ...startingInstallation,
    agent,
    app: { kind: "chat" as const, modelIds: ["test/secondary"] },
    eve: ["memory/file", "@acme/custom"],
    eveRegistries: { "@acme": "https://example.com/{name}.json" },
  };
  const { selection, inactive } = selectApplication(project, "board");
  assert.ok(selection.eve?.includes("@acme/custom") !== true);
  assert.ok(
    !resolveAgentCapabilities("board", selection).selected.includes(
      "tool/web_search"
    )
  );
  const changed = selectApplication(
    {
      ...selection,
      agent: {
        ...agent,
        reasoning: "high",
        disabledDefaultTools: ["tool/web_fetch"],
      },
    },
    "chat",
    inactive
  ).selection;
  assert.deepEqual(changed.app, project.app);
  assert.deepEqual(changed.agent, {
    ...agent,
    reasoning: "high",
    disabledDefaultTools: ["tool/web_fetch"],
  });
  assert.deepEqual(changed.eve?.toSorted(), project.eve.toSorted());
  assert.deepEqual(changed.eveRegistries, project.eveRegistries);
  const next = resolveAgentCapabilities("board", changed);
  assert.ok(next.selected.includes("tool/web_search"));
  assert.ok(!next.selected.includes("tool/web_fetch"));
});
