import { spawnSync } from "node:child_process";
import { defaultAgentConfiguration } from "../../../registry/agent-configuration";
import { serializeAppPreset } from "../../../registry/app-preset-wire";
import { encodeAppPreset } from "../../../registry/app-preset";
import type { InstallationSelection } from "../../../registry/installation";
import { expect, test } from "bun:test";
import {
  assertExclusiveInstallation,
  readCreateInstallation,
} from "./create-installation";
import { createCommand } from "../../../../apps/site/components/create-model";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import { parseCreateFlags } from "./selection-options";

test("Create's command round trips full and empty selections into the CLI", () => {
  for (const plugins of [[], ["feedback", "projects", "guest-chat"]]) {
    const selection = {
      gateway: "vercel",
      plugins,
      tools: [],
      storage: { source: "memory", options: {} },
    };
    const command = createCommand(DEFAULT_PRESET_CONFIG, "base", selection);
    const encoded =
      /--app-preset (?<selection>agent1_[A-Za-z0-9_-]+) -- --preset/u.exec(
        command
      )?.groups?.selection;
    expect(encoded).toBeDefined();
    const decoded = readCreateInstallation({ appPreset: encoded ?? "" });
    expect({ ...decoded, plugins: decoded.plugins.toSorted() }).toEqual({
      ...selection,
      plugins: plugins.toSorted(),
    });
  }
});

test("complete selection rejects invalid or ambiguous inputs before scaffolding", () => {
  expect(() => readCreateInstallation({ appPreset: "not-json" })).toThrow(
    "Agent configuration"
  );
  expect(() =>
    readCreateInstallation({
      installation: '{"gateway":"vercel","plugins":["attachment-uploads"]}',
    })
  ).toThrow("persistent");
  expect(() => {
    assertExclusiveInstallation({
      installation: "{}",
      projects: false,
      yes: true,
    });
  }).toThrow("cannot be combined");
  expect(() => {
    assertExclusiveInstallation({
      installation: "{}",
      target: "demo",
      yes: true,
    });
  }).not.toThrow();
});

test("presets configure the same agent and channels with or without a UI", () => {
  const agent = {
    model: "test/model",
    reasoning: "low",
    defaultTools: false,
    approval: "never",
  } as const;
  for (const app of [
    { kind: "none" },
    { kind: "chat" },
    { kind: "board", backend: "managed" },
  ] as const) {
    const selection: InstallationSelection = {
      app,
      agent,
      plugins: [],
      tools: [],
      channels: ["slack"],
      eve: ["tool/read_file", "channel/slack", "channel/teams"],
      ...(app.kind !== "none" && { gateway: "vercel" }),
    };
    const parsed = readCreateInstallation({
      appPreset: encodeAppPreset(selection),
    });
    expect(parsed).toMatchObject({
      app,
      agent,
      eve: ["tool/read_file"],
      channels: ["slack", "teams"],
    });
  }
  expect(() =>
    readCreateInstallation({
      installation: JSON.stringify({
        app: { kind: "none" },
        plugins: ["search"],
      }),
    })
  ).toThrow("without a UI");
});

test.each(["always", "consequential"] as const)(
  "Board rejects the %s approval policy in JSON and saved presets",
  (approval) => {
    const selection = {
      app: { kind: "board", backend: "managed" },
      gateway: "vercel",
      agent: { ...defaultAgentConfiguration, approval },
      tools: [],
      plugins: [],
    } satisfies InstallationSelection;
    expect(() =>
      readCreateInstallation({ installation: JSON.stringify(selection) })
    ).toThrow("Board runs unattended");
    expect(() =>
      readCreateInstallation({ appPreset: serializeAppPreset(selection) })
    ).toThrow("Board runs unattended");
  }
);

test("Board validates embedded disable overrides in JSON and saved presets", () => {
  const selection = {
    app: { kind: "board", backend: "managed" },
    gateway: "vercel",
    agent: {
      ...defaultAgentConfiguration,
      disabledDefaultTools: ["tool/agent"],
    },
    tools: [],
    plugins: [],
  } satisfies InstallationSelection;
  expect(() =>
    readCreateInstallation({ installation: JSON.stringify(selection) })
  ).toThrow("tool/agent is not a selectable default tool");
  expect(() =>
    readCreateInstallation({ appPreset: serializeAppPreset(selection) })
  ).toThrow("tool/agent is not a selectable default tool");
  expect(
    readCreateInstallation({
      installation: JSON.stringify({
        ...selection,
        agent: { disabledDefaultTools: ["tool/bash"] },
      }),
    }).agent?.disabledDefaultTools
  ).toEqual(["tool/bash"]);
});

test("generated shell command preserves custom values as one argument", () => {
  const selection = {
    gateway: "vercel",
    plugins: [],
    tools: ["deep-research"],
    storage: {
      source: "s3",
      options: { bucket: "team's 日本語 $(echo should-not-run)" },
    },
  };
  const command = createCommand(DEFAULT_PRESET_CONFIG, "radix", selection);
  // Only tokenize the generated command; never execute the CLI.
  const result = spawnSync(
    "/bin/sh",
    ["-c", `set -- ${command}; printf '%s\\0' "$@"`],
    { encoding: "utf-8" }
  );
  expect(result.status).toBe(0);
  const args = result.stdout.split("\0");
  const code = args[args.indexOf("--app-preset") + 1];
  expect(readCreateInstallation({ appPreset: code ?? "" })).toEqual(selection);
  expect(args.slice(args.indexOf("--") + 1, -1)).toEqual([
    "--preset",
    encodePreset(DEFAULT_PRESET_CONFIG),
    "--base",
    "radix",
  ]);
});

test("flags and presets normalize registry addresses and reject whitespace-only values", () => {
  const selection = { gateway: " openrouter ", plugins: [], tools: [] };
  const flags = parseCreateFlags({ gateway: selection.gateway });
  expect(flags.gateway).toBe("openrouter");
  expect(
    readCreateInstallation({ appPreset: encodeAppPreset(selection) }).gateway
  ).toBe(flags.gateway);
  expect(() => parseCreateFlags({ gateway: " " })).toThrow("--gateway");
  expect(() => encodeAppPreset({ ...selection, gateway: " " })).toThrow();
});

test("storage flags decode to an object at the CLI boundary", () => {
  const options = { bucket: "uploads", port: 2121, nested: { enabled: true } };
  expect(
    parseCreateFlags({ storageConfig: JSON.stringify(options) }).storageConfig
  ).toEqual(options);
  for (const input of ["{", "[]", "null", '"uploads"']) {
    expect(() => parseCreateFlags({ storageConfig: input })).toThrow(
      "--storage-config"
    );
  }
});

test("flag errors identify nested fields and repeated item indexes", () => {
  expect(() =>
    parseCreateFlags({ agentConfig: '{"limits":{"sessionTimeoutMs":"bad"}}' })
  ).toThrow(/--agent-config[\s\S]*limits\.sessionTimeoutMs/u);
  expect(() => parseCreateFlags({ auth: ["github", "typo"] })).toThrow(
    /--auth[\s\S]*\[1\]/u
  );
});

test("compact presets enforce dependencies before scaffolding", () => {
  const code = encodeAppPreset({
    gateway: "vercel",
    plugins: ["attachment-uploads"],
    tools: [],
  });
  expect(() => readCreateInstallation({ appPreset: code })).toThrow(
    "persistent"
  );
  expect(() =>
    readCreateInstallation({
      appPreset: encodeAppPreset({ plugins: [], tools: [] }),
    })
  ).toThrow("gateway");
});

test("App presets and JSON have distinct mutually exclusive flags", () => {
  const selection = { gateway: "vercel", plugins: [], tools: [] };
  const installation = JSON.stringify(selection);
  expect(readCreateInstallation({ installation })).toEqual(selection);
  expect(() =>
    readCreateInstallation({ appPreset: "a1", installation })
  ).toThrow("cannot be combined");
  expect(() => readCreateInstallation({ appPreset: installation })).toThrow(
    "expects a compact code"
  );
  expect(() => readCreateInstallation({ installation: "a1" })).toThrow(
    "expects JSON"
  );
  expect(() =>
    readCreateInstallation({ installation, storageConfig: {} })
  ).toThrow("Include storage options");
  expect(() => {
    assertExclusiveInstallation({ appPreset: "a1", projects: true });
  }).toThrow("cannot be combined");
});

test("catalog flags and a builder preset replay the same provider, auth and live EVE choices", async () => {
  const { selectionCommand } = await import("./selection-options");
  const { createSelectionFromFlags } = await import("./create-menu");
  const args = [
    "--gateway",
    "openrouter",
    "--storage-provider",
    "s3",
    "--storage-config",
    '{"bucket":"uploads"}',
    "--auth",
    "google",
    "--auth",
    "vercel",
    "--eve-item",
    "extension/future-item",
    "--eve-item",
    "https://example.org/r/item.json",
    "--eve-item",
    "extension/future-item",
    "--disabled-default-tool",
    "tool/bash",
    "--plugin",
    "feedback",
    "--plugin",
    "parallel-responses",
  ];
  const options = selectionCommand("create")
    .parse(args, { from: "user" })
    .opts();
  const selection = await createSelectionFromFlags(
    "/unused",
    parseCreateFlags(options)
  );
  expect(selection.eve).toEqual([
    "extension/future-item",
    "https://example.org/r/item.json",
  ]);
  expect(selection.auth).toEqual(["google", "vercel"]);
  expect(selection.plugins).toEqual(["feedback", "parallel-responses"]);
  expect(selection.storage).toEqual({
    source: "s3",
    options: { bucket: "uploads" },
  });
  expect(selection.agent?.disabledDefaultTools).toEqual(["tool/bash"]);
  expect(
    readCreateInstallation({ appPreset: encodeAppPreset(selection) })
  ).toEqual(selection);
  expect(() => parseCreateFlags({ auth: ["typo"] })).toThrow("--auth");
  expect(() => parseCreateFlags({ eveItem: ["bad-id"] })).toThrow("--eve-item");
  expect(
    createSelectionFromFlags(
      "/unused",
      parseCreateFlags({ eveItem: ["@team/search"] })
    )
  ).rejects.toThrow("Configure @team");
  expect(() => parseCreateFlags({ agentConfig: "[]" })).toThrow(
    "--agent-config"
  );
});

test("legacy external storage keys retain their adapter's JSON values", async () => {
  const { resolveStorage } = await import("../registry/storage");
  const { registryResolution } = await import("../registry/resolution-context");
  const { applyStorageOptions } = await import("./storage-provider");
  const source = "@team/s3-storage";
  const item = {
    type: "registry:item" as const,
    name: "s3-storage",
    files: [
      {
        path: "storage.ts",
        target: "~/chatjs/providers/storage.ts",
        type: "registry:file" as const,
      },
    ],
    meta: {
      chatjs: {
        contractVersion: 1,
        id: "s3",
        kind: "storage",
        configKeys: ["settings"],
        envRequirements: [{ options: [["TEAM_TOKEN"]] }],
      },
    },
  };
  await registryResolution.run(new Map([[source, item]]), async () => {
    const options = { settings: { pool: 3 } };
    const storage = applyStorageOptions(await resolveStorage(source), options);
    expect(storage.options).toEqual(options);
    expect(storage.definition.envRequirements).toEqual([
      { options: [["TEAM_TOKEN"]] },
    ]);
  });
});

test("Create exports external providers for validation by the installation planner", () => {
  const selection = {
    gateway: "https://registry.example/r/custom-gateway.json",
    sandbox: "https://registry.example/r/custom-sandbox.json",
    plugins: [],
    tools: ["generate-image"],
    storage: { source: "vercel-blob", options: {} },
  };
  const command = createCommand(DEFAULT_PRESET_CONFIG, "base", selection);
  const appPreset = command.split("--app-preset ")[1]?.split(" ")[0];
  expect(appPreset).toBeDefined();
  expect(readCreateInstallation({ appPreset })).toEqual(selection);
  expect(
    readCreateInstallation({ installation: JSON.stringify(selection) })
  ).toEqual(selection);
  for (const gateway of ["typo", "http://registry.example/gateway.json"]) {
    expect(() =>
      readCreateInstallation({
        appPreset: encodeAppPreset({ ...selection, gateway }),
      })
    ).toThrow("Unknown gateway");
  }
  expect(() =>
    readCreateInstallation({
      appPreset: encodeAppPreset({ ...selection, gateway: "openrouter" }),
    })
  ).toThrow("image generation");
});

test("app presets retain public external item addresses for the installation planner", () => {
  const tool = "https://registry.example/r/tool.json";
  const plugin = "https://registry.example/r/plugin.json";
  const selection = {
    gateway: "vercel",
    tools: [tool],
    plugins: [plugin],
    registrySources: [
      {
        url: "https://registry.example/r/registry.json",
        selected: [tool, plugin],
      },
    ],
    eve: ["@example/analysis/insights"],
    eveRegistries: { "@example": "https://registry.example/items/{name}.json" },
  };
  expect(
    readCreateInstallation({ appPreset: encodeAppPreset(selection) })
  ).toEqual(selection);
});

test("app presets reject ambiguous EVE registry namespaces and templates", () => {
  const namespace = "@team";
  const first = { url: "https://registry.example/r/registry.json", namespace };
  const other = { url: "https://other.example/r/registry.json", namespace };
  const config = { gateway: "vercel", plugins: [], tools: [] };
  expect(() =>
    encodeAppPreset({ ...config, registrySources: [first, other] })
  ).toThrow("Use each EVE namespace for only one registry.");
  expect(() =>
    encodeAppPreset({
      ...config,
      registrySources: [first],
      eveRegistries: { [namespace]: "https://other.example/r/{name}.json" },
    })
  ).toThrow("Use the same item template for @team throughout the preset.");
});
