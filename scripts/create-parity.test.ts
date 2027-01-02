import { renderAgentConfiguration } from "../packages/cli/src/helpers/agent-configuration";
import { setupRequirements } from "../apps/site/components/create-preview/setup-guidance";
import { collectEnvChecklist } from "../packages/cli/src/helpers/env-checklist";
import { rejects } from "node:assert/strict";
import { planFromCatalog } from "./create-planner.fixture";
import { pluginItem } from "../packages/registry/plugin-item";
import {
  pickerOptionsFor,
  installationSelectionSchema,
  defaultAuthProviders,
} from "../packages/registry/installation";
import {
  applySetupPreset,
  setupPresets,
} from "../packages/registry/setup-presets";
import { applyFactoryTemplate } from "../packages/registry/project-templates";
import { defaultAgentConfiguration } from "../packages/registry/agent-configuration";
import { registry } from "../packages/registry/registry";
import {
  agentPresetIds,
  applyAgentPreset,
} from "../packages/registry/agent-presets";
import {
  installationCatalog,
  installationCatalogItem,
  resolveInstallationSelection,
} from "../packages/registry/installation-catalog";
import { readCreateInstallation } from "../packages/cli/src/helpers/create-installation";
import { defineWebApplication } from "../packages/registry/define-application";
import {
  createSections,
  supportsCreateSection,
} from "../packages/registry/create-catalog";
import { expect, test } from "bun:test";
import { startingInstallation } from "../apps/site/components/create-model";
import {
  agentConnection,
  selectApplication,
  selectHostingTarget,
  selectGateway,
  selectBackend,
  inactiveSettingsSchema,
} from "../packages/registry/project-configuration";
import { createSelectionFromFlags } from "../packages/cli/src/helpers/create-menu";
import { encodeAppPreset } from "../packages/registry/app-preset";
import {
  applicationIds,
  defaultPlugins,
  applications,
} from "../packages/registry/applications";
import { hostingTargets } from "../packages/registry/infrastructure";
import type { InstallationSelection } from "../packages/registry/installation";
import { resolveProject } from "../packages/registry/project-plan";

// Compare the effective settings. The CLI can omit defaults and resolves the
// default model picker later, after checking externally installed providers.
const settings = (selection: InstallationSelection) => {
  const { infrastructure, capabilities, descriptor } =
    resolveProject(selection);
  return {
    infrastructure,
    agent: capabilities.selected.toSorted(),
    options: selection.agent ?? defaultAgentConfiguration,
    channels: selection.channels ?? [],
    targets: selection.targets ?? [],
    eveRegistries: selection.eveRegistries ?? {},
    registrySources: selection.registrySources ?? [],
    gateway: selection.gateway,
    restrictAccess: selection.restrictAccess ?? false,
    auth: descriptor.web
      ? (selection.auth ?? defaultAuthProviders)
      : selection.auth,
    storage: selection.storage,
    sandbox: selection.sandbox,
    tools: selection.tools,
  };
};

const catalog = installationCatalog(registry.items);
const replay = (selection: InstallationSelection) => {
  const result = resolveInstallationSelection(selection, catalog);
  expect(result.issues).toEqual([]);
  if (!result.exportable) {
    throw new Error("Missing export");
  }
  const installed = readCreateInstallation({
    appPreset: encodeAppPreset(result.exportable),
  });
  expect(installed).toEqual(result.exportable);
  return installed;
};

for (const app of ["chat", "board"] as const) {
  test(`restricted ${app} matches the CLI selection`, async () => {
    const cli = await createSelectionFromFlags(process.cwd(), {
      app,
      restrictAccess: true,
    });
    const selected = selectApplication(startingInstallation, app).selection;
    const exported = replay({ ...selected, restrictAccess: true });
    expect(exported.restrictAccess).toBe(true);
    expect(settings(exported)).toEqual(settings(cli));
  });
}

for (const app of applicationIds) {
  for (const hosting of hostingTargets) {
    const starter = applications[app];
    const backends =
      "backend" in starter.selection.shape && hosting === "vercel"
        ? starter.selection.shape.backend.unwrap().options
        : [undefined];
    for (const boardBackend of backends) {
      test(`Create and CLI agree for ${app} on ${hosting} with ${boardBackend ?? "default"} backend`, async () => {
        const cli = await createSelectionFromFlags(process.cwd(), {
          app,
          hosting,
          boardBackend,
        });
        const draft = selectHostingTarget(
          startingInstallation,
          hosting
        ).selection;
        const selected = selectApplication(draft, app).selection;
        const selection = boardBackend
          ? selectBackend(selected, boardBackend).selection
          : selected;
        const exported = replay(selection);
        expect(settings(exported)).toEqual(settings(cli));
      });
    }
  }
}

const sections = (app: Parameters<typeof supportsCreateSection>[0]) =>
  createSections
    .filter(({ value }) => supportsCreateSection(app, value))
    .map(({ value }) => value);

test("a minimal web starter opts into plugins, desktop and registry tools independently", () => {
  const minimal = defineWebApplication("help-desk", { label: "Help Desk" });
  expect(sections(minimal)).toEqual(["appearance", "agent", "setup"]);
  expect(minimal.registryTools).toBe(false);
  const extended = defineWebApplication("help-desk", {
    label: "Help Desk",
    plugins: { capabilities: ["desktop"] },
  });
  expect(sections(extended)).toEqual([
    "platforms",
    "appearance",
    "plugins",
    "agent",
    "setup",
  ]);
  expect(extended.registryTools).toBe(false);
});

for (const app of applicationIds) {
  for (const agentPreset of agentPresetIds) {
    test(`${app} ${agentPreset} preserves configuration through CLI replay`, async () => {
      const agentConfig = {
        ...defaultAgentConfiguration,
        model: "test/model",
        reasoning: "high" as const,
        limits: { sessionTimeoutMs: 90_000 },
      };
      const project = selectApplication(
        { ...startingInstallation, agent: agentConfig, channels: ["slack"] },
        app
      ).selection;
      const exported = replay(applyAgentPreset(project, agentPreset));
      const cli = await createSelectionFromFlags(".", {
        app,
        agentPreset,
        agentConfig,
        channel: ["slack"],
      });
      expect(exported.agent).toEqual(cli.agent);
      expect(exported.channels).toEqual(cli.channels);
      expect(exported.eve).toEqual(cli.eve);
      expect(exported.plugins).toEqual([...defaultPlugins(applications[app])]);
      expect(settings(exported)).toEqual(settings(cli));
      expect(resolveProject(exported).distribution.eve).toEqual(
        resolveProject(cli).distribution.eve
      );
    });
  }
}
test("Factory and a gateway edit produce the same project across both entry points", async () => {
  const project = selectApplication(startingInstallation, "board").selection;
  const exported = replay(applyFactoryTemplate(project));
  const cli = await createSelectionFromFlags(".", {
    projectTemplate: "factory",
  });
  expect(exported).toEqual({ ...cli, auth: defaultAuthProviders });
  const changed = selectGateway(exported, "openai-compatible").selection;
  expect(changed.agent?.model).toBeUndefined();
  expect(replay(changed).gateway).toBe("openai-compatible");
});
test("Research stays portable and installs only once across web apps", () => {
  const chat = { ...startingInstallation, tools: ["deep-research"] };
  const board = selectApplication(chat, "board");
  const research = replay(applyAgentPreset(board.selection, "research"));
  expect(resolveProject(research).distribution.eve).toContain(
    "@chatjs/deep-research"
  );
  const restored = replay(
    selectApplication(research, "chat", board.inactive).selection
  );
  expect(resolveProject(restored).distribution.eve).toContain(
    "@chatjs/deep-research"
  );
  expect(resolveProject(restored).distribution.tools).toEqual([]);
});
for (const id of [
  "channel/web",
  "channel/web-tanstack",
  "channel/web-sign-in-with-vercel",
]) {
  test(`${id} stays editable but blocks generation of a second frontend`, () => {
    const project = {
      app: { kind: "none" as const },
      tools: [],
      plugins: [],
      eve: [id],
    };
    const result = resolveInstallationSelection(project, catalog);
    expect(result.exportable).toBeNull();
    expect(result.selection.eve).toEqual(project.eve);
    expect(() =>
      readCreateInstallation({ appPreset: encodeAppPreset(project) })
    ).toThrow(/manual composition/u);
  });
}

test("a native EVE item survives removing and restoring the web app and its plugins", () => {
  const eveRegistries = { "@acme": "https://registry.example/r/{name}.json" };
  const chat = replay({
    ...startingInstallation,
    plugins: ["feedback"],
    tools: [],
    eve: ["@acme/analytics"],
    eveRegistries,
  });
  const standalone = selectApplication(chat, "none");
  const worker = replay(standalone.selection);
  const restored = replay(
    selectApplication(worker, "chat", standalone.inactive).selection
  );
  expect(worker.plugins).toEqual([]);
  expect(restored.plugins).toEqual(["feedback"]);
  for (const project of [chat, worker, restored]) {
    expect(resolveProject(project).capabilities.native).toEqual([
      "@acme/analytics",
    ]);
    expect(project.eveRegistries).toEqual(eveRegistries);
    expect(project.tools).toEqual([]);
  }
});
test("a third starter resolves its Search variant and portable Image Viewer through Create and CLI", () => {
  // Isolate the generated-index fixture from other tests sharing Bun's module cache.
  const result = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `
   import {mock} from "bun:test";
   import {defineWebApplication} from "./packages/registry/define-application";
   import {webApplications} from "./packages/registry/applications.generated";
   import {pluginItems} from "./packages/registry/src/plugins/catalog";
   import {pluginItem} from "./packages/registry/plugin-item";
   const search = pluginItem(["apps/chat/chat.slots.tsx","apps/help-desk/help-desk.slots.tsx"],{name:"search",app:"help-desk"});
   const items = [...pluginItems,search];
   mock.module("./packages/registry/src/plugins/catalog",()=>({pluginItems:items}));
   mock.module("./packages/registry/applications.generated",()=>({webApplications:{
      ...webApplications,"help-desk":defineWebApplication("help-desk",{label:"Help Desk",registryTools:true,modelPicker:true,
        plugins:{capabilities:["file-viewer-actions"],defaults:["search","image-viewer"]}})
   }}));
   const {selectApplication}=await import("./packages/registry/project-configuration");
   const {encodeAppPreset}=await import("./packages/registry/app-preset");
   const {readCreateInstallation}=await import("./packages/cli/src/helpers/create-installation");
   const {createSelectionFromFlags}=await import("./packages/cli/src/helpers/create-menu");
   const cli=await createSelectionFromFlags(".",{app:"help-desk",tool:["deep-research"],sandboxProvider:"just-bash"});
   const {selection}=selectApplication({tools:["deep-research"],plugins:["search"],sandbox:"just-bash"},"help-desk");
   const {applications,pluginItemFor}=await import("./packages/registry/applications");
   const variant = pluginItemFor(applications["help-desk"], "search");
   const {planFromCatalog}=await import("./scripts/create-planner.fixture");
   const {registry}=await import("./packages/registry/registry");
   const {installationCatalog,resolveInstallationSelection}=await import("./packages/registry/installation-catalog");
   const {pickerOptionsFor}=await import("./packages/registry/installation");
   const draft=resolveInstallationSelection(selection,installationCatalog(registry.items));
   if(!draft.exportable) throw new Error(draft.issues.join(", "));
   const replay=readCreateInstallation({appPreset:encodeAppPreset(draft.exportable)});
   const plan=await planFromCatalog(replay);
   console.log(JSON.stringify([cli,replay,variant.files.map(file=>file.path),plan.targetTools.map(tool=>tool.id),plan.plugins.map(plugin=>plugin.id).sort(),pickerOptionsFor(applications["help-desk"])]));
 `,
    ],
    { cwd: new URL("..", import.meta.url).pathname }
  );
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  const expected = {
    app: { kind: "help-desk" },
    plugins: ["search", "image-viewer"],
    tools: ["deep-research"],
    sandbox: "just-bash",
  };
  expect(JSON.parse(result.stdout.toString())).toMatchObject([
    expected,
    expected,
    ["src/plugins/search/apps/help-desk/help-desk.slots.tsx"],
    ["deep-research"],
    ["image-viewer", "search"],
    [],
  ]);
});

for (const app of applicationIds) {
  for (const preset of setupPresets) {
    test(`${app} replays ${preset.label} with the same services as explicit flags`, async () => {
      const { web } = applications[app];
      const selection = applySetupPreset(
        selectApplication(startingInstallation, app).selection,
        preset
      );
      const exported = replay(selection);
      const cli = await createSelectionFromFlags(".", {
        app,
        hosting: preset.target,
        database:
          web || preset.workflows === "postgres" ? preset.database : undefined,
        workflows: web ? undefined : (preset.workflows ?? undefined),
        storageProvider:
          web && !resolveProject(exported).infrastructure.includedStorage
            ? preset.storage
            : undefined,
      });
      expect(settings(exported)).toEqual(settings(cli));
    });
  }
}

test("a web round trip restores the registry, desktop and sign-in selections after a standalone edit", () => {
  const project: InstallationSelection = {
    ...startingInstallation,
    auth: ["google"],
    restrictAccess: true,
    targets: ["electron"],
    eve: ["@acme/lookup"],
    eveRegistries: { "@acme": "https://example.com/r/{name}.json" },
    registrySources: [
      {
        namespace: "@acme",
        url: "https://example.com/r/registry.json",
        selected: ["@acme/lookup"],
      },
    ],
  };
  const worker = selectApplication(project, "none");
  const exported = replay(worker.selection);
  expect(exported.auth).toBeUndefined();
  expect(exported.restrictAccess).toBeUndefined();
  expect(exported.targets).toBeUndefined();
  const chat = selectApplication(
    { ...exported, channels: ["slack"] },
    "chat",
    worker.inactive
  );
  expect(replay(chat.selection)).toMatchObject({
    ...project,
    channels: ["slack"],
  });
});

const reload = (draft: ReturnType<typeof selectApplication>) => ({
  selection: replay(draft.selection),
  inactive: inactiveSettingsSchema.parse(draft.inactive),
});

test("changing apps never resets a compatible explicit host provider", async () => {
  const chat = await createSelectionFromFlags(".", {
    app: "chat",
    hosting: "self-hosted",
    storageProvider: "vercel-blob",
  });
  const cloud = selectHostingTarget(chat, "vercel");
  const local = selectHostingTarget(
    cloud.selection,
    "self-hosted",
    cloud.inactive
  );
  expect(replay(local.selection).storage).toEqual(chat.storage);
  const worker = reload(selectApplication(chat, "none"));
  expect(worker.selection.storage).toBeUndefined();
  expect(
    replay(
      selectApplication(worker.selection, "chat", worker.inactive).selection
    ).storage
  ).toEqual(chat.storage);
  const fresh = selectApplication(
    { app: { kind: "none" }, plugins: [], tools: [] },
    "chat"
  );
  expect(replay(fresh.selection).storage).toEqual(startingInstallation.storage);
});

test("managed storage parks provider options across backend and app edits", () => {
  const storage = {
    source: "s3",
    options: { bucket: "example", region: "us-east-1" },
  };
  const board = reload(
    selectApplication({ ...startingInstallation, storage }, "board")
  );
  expect(board.selection.storage).toBeUndefined();
  const postgres = selectBackend(board.selection, "postgres", board.inactive);
  expect(replay(postgres.selection).storage).toEqual(storage);
  const managed = selectBackend(
    postgres.selection,
    "managed",
    postgres.inactive
  );
  expect(replay(managed.selection).storage).toBeUndefined();
  const chat = selectApplication(managed.selection, "chat", managed.inactive);
  expect(replay(chat.selection).storage).toEqual(storage);
});

test("hosting round trips restore managed backends and private disk choices", () => {
  const board = reload(selectApplication(startingInstallation, "board"));
  const local = selectHostingTarget(
    board.selection,
    "self-hosted",
    board.inactive
  );
  expect(replay(local.selection).storage?.source).toBe("fs");
  const managed = selectHostingTarget(
    local.selection,
    "vercel",
    local.inactive
  );
  expect(replay(managed.selection).app).toEqual(board.selection.app);
  expect(managed.selection.storage).toBeUndefined();
  const localAgain = selectHostingTarget(
    managed.selection,
    "self-hosted",
    managed.inactive
  );
  expect(replay(localAgain.selection).storage).toEqual(local.selection.storage);
});

test("gateway changes isolate picker and compaction models, including a picker parked on Board", () => {
  const id = "anthropic/claude-opus-5.5";
  const agent = {
    ...defaultAgentConfiguration,
    model: id,
    compaction: { model: id, threshold: 0.75 },
  };
  const chat = {
    ...startingInstallation,
    app: { kind: "chat" as const, modelIds: [id] },
    agent,
  };
  for (const app of ["chat", "board"] as const) {
    const draft = reload(selectApplication(chat, app));
    const changed = selectGateway(draft.selection, "openai", draft.inactive);
    const exported = replay(changed.selection);
    expect(exported.agent?.model).toBeUndefined();
    expect(exported.app).not.toHaveProperty("modelIds");
    expect(exported.agent?.compaction).toEqual({ threshold: 0.75 });
    expect(changed.paused).toBe(true);
    const back = selectGateway(
      exported,
      "vercel",
      inactiveSettingsSchema.parse(changed.inactive)
    );
    const restored = selectApplication(back.selection, "chat", back.inactive);
    expect(replay(restored.selection).agent).toEqual(agent);
    expect(replay(restored.selection).app).toEqual(chat.app);
  }
});

test("a preset can fill the active budget while suspended items remain recoverable", () => {
  const eve = Array.from(
    { length: 200 },
    (_, i) => `https://example.com/r/${i}.json`
  );
  const board = reload(
    selectApplication({ ...startingInstallation, eve }, "board")
  );
  const coding = replay(applyAgentPreset(board.selection, "coding"));
  const chat = selectApplication(coding, "chat", board.inactive);
  expect(chat.deferred.length).toBe(coding.eve?.length ?? 0);
  expect(replay(chat.selection).eve).toHaveLength(200);
  for (const item of coding.eve ?? []) {
    expect(chat.selection.eve).toContain(item);
  }
  const again = reload(
    selectApplication(
      {
        ...chat.selection,
        eve: chat.selection.eve?.filter((id) => eve.includes(id)),
      },
      "board",
      chat.inactive
    )
  );
  const restored = selectApplication(again.selection, "chat", again.inactive);
  expect(restored.deferred).toEqual([]);
  expect(replay(restored.selection).eve).toEqual(eve);
});

test("only compatible composer plugins appear as model selection choices", () => {
  expect(
    pickerOptionsFor(applications.chat).map((option) => option.value)
  ).toEqual(["none", "single", "parallel"]);
  expect(pickerOptionsFor(applications.board)).toEqual([]);
  expect(pickerOptionsFor(applications.none)).toEqual([]);
});

for (const kind of ["math", "mermaid"] as const) {
  test(`Create and CLI catch an external ${kind} provider conflict without loading UI code`, async () => {
    const address = "https://studio.example/custom.json";
    const item = pluginItem(
      ["markdown.ts"],
      { name: "custom" },
      {
        streamdown: [kind],
        requiresCapabilities: ["markdown"],
      }
    );
    const external = { ...installationCatalogItem(item), address };
    const input = {
      gateway: "vercel",
      plugins: [`streamdown-${kind}`, address],
      tools: [],
    };
    const draft = resolveInstallationSelection(input, [...catalog, external]);
    expect(draft.exportable).toBeNull();
    expect(draft.issues).toHaveLength(1);
    expect(draft.issues[0]).toContain(
      `Only one plugin may supply Streamdown ${kind}`
    );
    expect(draft.issues[0]).toContain("custom");
    await rejects(
      planFromCatalog(input, [[address, item]]),
      /Only one plugin may supply Streamdown/u
    );
    const other = kind === "math" ? "mermaid" : "math";
    const valid = { ...input, plugins: [`streamdown-${other}`, address] };
    expect(
      resolveInstallationSelection(valid, [...catalog, external]).issues
    ).toEqual([]);
    await planFromCatalog(valid, [[address, item]]);
  });
}

test("Create and CLI reject the same exclusive slot conflict with an external plugin", async () => {
  const address = "https://studio.example/custom.json";
  const item = pluginItem(
    ["conversation/turn-models.ts"],
    { name: "custom" },
    { requiresApp: "chat" }
  );
  const alone = resolveInstallationSelection(
    { gateway: "vercel", plugins: [address], tools: [] },
    [...catalog, { ...installationCatalogItem(item), address }]
  );
  expect(
    alone.explanations.find((entry) => entry.source === address)?.slots
  ).toMatchObject([
    {
      slot: "conversation/turn-models.ts",
      composition: "provide",
      owner: "custom",
    },
  ]);
  const input = {
    gateway: "vercel",
    plugins: ["model-picker", address],
    tools: [],
  };
  const draft = resolveInstallationSelection(input, [
    ...catalog,
    { ...installationCatalogItem(item), address },
  ]);
  expect(draft.exportable).toBeNull();
  expect(draft.issues).toHaveLength(1);
  expect(draft.issues[0]).toContain(
    "Only one plugin may supply the turn model picker"
  );
  await rejects(
    planFromCatalog(input, [[address, item]]),
    /Only one plugin may supply the turn model picker/u
  );
});

for (const kind of ["chat", "board"] as const) {
  test(`a dependency on the public Search selector resolves only the ${kind} variant`, async () => {
    const address = "https://studio.example/extra.json";
    const item = pluginItem(
      [`${kind}.slots.tsx`],
      { name: "extra", registryDependencies: ["@chatjs/search"] },
      { requiresApp: kind, requiresPlugins: ["search"] }
    );
    const input = {
      ...selectApplication(startingInstallation, kind).selection,
      gateway: "vercel",
      plugins: [address],
      tools: [],
    };
    const draft = resolveInstallationSelection(input, [
      ...catalog,
      { ...installationCatalogItem(item), address },
    ]);
    expect(draft.issues).toEqual([]);
    expect(draft.exportable?.plugins).toEqual([address, "search"]);
    const plan = await planFromCatalog(input, [[address, item]]);
    expect(
      plan.plugins.filter((plugin) => plugin.id === "search")
    ).toMatchObject([{ requiresApp: kind }]);
  });
}

test("a transitive registry tool respects the same host restriction in both planners", async () => {
  const address = "https://studio.example/workspace.json";
  const item = pluginItem(
    ["board.slots.tsx"],
    { name: "workspace", registryDependencies: ["@chatjs/deep-research"] },
    { requiresApp: "board" }
  );
  const input = {
    ...selectApplication(startingInstallation, "board").selection,
    plugins: [address],
  };
  const draft = resolveInstallationSelection(input, [
    ...catalog,
    { ...installationCatalogItem(item), address },
  ]);
  expect(draft.exportable).toBeNull();
  expect(draft.issues).toContain(
    "Board requires native EVE tools. Use --eve-item."
  );
  await rejects(
    planFromCatalog(input, [[address, item]]),
    /Board requires native EVE tools/u
  );
});

test("tool dependencies use public registration keys and cannot shadow a provider", async () => {
  const address = "https://studio.example/extra-tool.json";
  const input = {
    gateway: "vercel",
    storage: { source: "vercel-blob", options: {} },
    plugins: [],
    tools: ["generate-image", address],
  };
  const resolve = (toolExport: string, required: string) => {
    const item = {
      name: "extra-tool",
      type: "registry:item" as const,
      meta: {
        chatjs: {
          kind: "tool",
          contractVersion: 1,
          id: "extra-tool",
          tools: [{ toolExport }],
          requiresTools: [required],
        },
      },
    };
    const draft = resolveInstallationSelection(input, [
      ...catalog,
      { ...installationCatalogItem(item), address },
    ]);
    return {
      draft,
      plan: async () => await planFromCatalog(input, [[address, item]]),
    };
  };
  const shadow = resolve("generateImage", "generateImage");
  expect(shadow.draft.exportable).toBeNull();
  await rejects(
    shadow.plan,
    /Duplicate installed tool registration key: generateImage/u
  );
  const internal = resolve("extra", "generateImageTool");
  expect(internal.draft.exportable).toBeNull();
  await rejects(internal.plan, /requires installed tools: generateImageTool/u);
  const valid = resolve("extra", "generateImage");
  expect(valid.draft.issues).toEqual([]);
  const plan = await valid.plan();
  expect(plan.targetTools).toHaveLength(2);
});

const studioAddress = (id: string) => `https://studio.example/${id}.json`;
test("Create and CLI follow explicit edges once, including shared dependencies and cycles", async () => {
  const entry = (id: string, dependencies: string[]) =>
    [
      studioAddress(id),
      pluginItem(
        ["chat.slots.tsx"],
        { name: id, registryDependencies: dependencies.map(studioAddress) },
        { requiresApp: "chat", requiresPlugins: dependencies }
      ),
    ] as const;
  const items = [
    entry("first", ["base"]),
    entry("second", ["base"]),
    entry("base", ["first"]),
  ];
  const input = {
    gateway: "vercel",
    tools: [],
    plugins: [studioAddress("first"), studioAddress("second")],
  };
  const draft = resolveInstallationSelection(input, [
    ...catalog,
    ...items.map(([source, item]) => ({
      ...installationCatalogItem(item),
      address: source,
      dependencies: item.registryDependencies ?? [],
    })),
  ]);
  expect(draft.issues).toEqual([]);
  expect(draft.exportable?.plugins).toEqual(
    ["first", "second", "base"].map(studioAddress)
  );
  expect(draft.reasons[studioAddress("base")]).toEqual(["First", "Second"]);
  const plan = await planFromCatalog(
    input,
    items.map(([source, item]) => [source, item])
  );
  expect(plan.plugins.map((plugin) => plugin.id)).toEqual([
    "first",
    "second",
    "base",
  ]);
});

test("a required ID alone cannot select a registry item", async () => {
  const address = "https://studio.example/extra.json";
  const item = pluginItem(
    ["chat.slots.tsx"],
    { name: "extra" },
    { requiresApp: "chat", requiresPlugins: ["search"] }
  );
  const input = { gateway: "vercel", plugins: [address], tools: [] };
  const draft = resolveInstallationSelection(input, [
    ...catalog,
    { ...installationCatalogItem(item), address },
  ]);
  expect(draft.exportable).toBeNull();
  expect(draft.issues).toEqual([
    "extra requires installed plugin: search. Select an explicit source for each missing plugin.",
  ]);
  await rejects(
    planFromCatalog(input, [[address, item]]),
    /extra requires installed plugin: search/u
  );
});

test("external native tool UI consumes a selected workflow and never supplies it", async () => {
  const source = "https://studio.example/weather.json";
  const address = "https://studio.example/weather-ui.json";
  const integration = (name: string) =>
    pluginItem(
      ["tool-ui.ts"],
      { name },
      { requiresApp: "chat", nativeTool: { name: "forecast", source } }
    );
  const first = integration("weather-ui");
  const other = integration("other-ui");
  const second = "https://studio.example/other-ui.json";
  const entries = [
    ...catalog,
    { ...installationCatalogItem(first), address },
    { ...installationCatalogItem(other), address: second },
  ];
  const input = {
    gateway: "vercel",
    plugins: [address],
    tools: [],
    eve: [source],
  };
  const draft = resolveInstallationSelection(input, entries);
  expect(draft.issues).toEqual([]);
  expect(draft.distribution.eve).toEqual([source]);
  expect(draft.distribution.tools).toEqual([]);
  const plan = await planFromCatalog(input, [[address, first]]);
  expect(plan.sources).not.toContain(source);
  expect(plan.targetTools).toEqual([]);
  expect(plan.targetPlugins[0].nativeTool?.name).toBe("forecast");
  const missing = { ...input, eve: [] };
  expect(resolveInstallationSelection(missing, entries).exportable).toBeNull();
  await rejects(
    planFromCatalog(missing, [[address, first]]),
    /requires forecast/u
  );
  const duplicate = { ...input, plugins: [address, second] };
  expect(resolveInstallationSelection(duplicate, entries).issues[0]).toContain(
    "Duplicate native tool UI"
  );
  await rejects(
    planFromCatalog(duplicate, [
      [address, first],
      [second, other],
    ]),
    /Duplicate native tool UI/u
  );
});
test("a copied workflow cannot satisfy an integration pinned to a different publisher", async () => {
  const source = "https://studio.example/copy.json";
  const item = registry.items.find(({ name }) => name === "deep-research");
  if (!item) {
    throw new Error("Missing research fixture");
  }
  const input = {
    gateway: "vercel",
    plugins: ["research-reports"],
    tools: [source],
  };
  const entries = [
    ...catalog,
    { ...installationCatalogItem(item), address: source },
  ];
  const draft = resolveInstallationSelection(input, entries);
  expect(draft.issues.join(" ")).toContain(
    "conflicts with the installed deepResearch"
  );
  await rejects(
    planFromCatalog(input, [[source, item]]),
    /conflicts with the installed deepResearch/u
  );
});
test("shared source explanations preserve each selected consumer across both planners", async () => {
  const input = {
    gateway: "vercel",
    plugins: ["image-gallery", "image-viewer"],
    tools: [],
  };
  const draft = resolveInstallationSelection(input, catalog);
  const plan = await planFromCatalog(input);
  const paths = draft.explanations.find(
    (item) => item.source === "image-actions"
  )?.paths;
  expect(paths).toHaveLength(2);
  expect(paths?.every((path) => path.includes("image-modal"))).toBe(true);
  const cli = plan.explanations.find(
    (item) => item.source === "@chatjs/image-actions"
  );
  expect(cli?.paths).toHaveLength(2);
  expect(cli?.paths.every((path) => path.includes("@chatjs/image-modal"))).toBe(
    true
  );
});

test("Multi-Agent is selected and installed as a Board plugin", async () => {
  const input = {
    ...selectApplication(startingInstallation, "board").selection,
    plugins: ["multi-agent"],
  };
  const draft = resolveInstallationSelection(input, catalog);
  expect(draft.issues).toEqual([]);
  expect(draft.exportable?.plugins).toContain("multi-agent");
  const plan = await planFromCatalog(input);
  const plugin = plan.plugins.find((item) => item.id === "multi-agent");
  expect(plugin?.files).not.toContain("agent/extensions/board.ts");
  expect(plugin?.files).toContain(
    "chatjs/plugins/multi-agent/board/agent-runtime.ts"
  );
});

test("a connected Board cannot install a local agent runtime", async () => {
  const input = {
    ...selectApplication(startingInstallation, "board").selection,
    app: agentConnection({ kind: "board", backend: "managed" }, true),
    plugins: ["multi-agent"],
  };
  expect(
    resolveInstallationSelection(input, catalog).issues.join(" ")
  ).toContain("needs Board’s own worker");
  await rejects(planFromCatalog(input), /needs Board’s own worker/u);
});

test("Board profiles require a deployment with native agent registration", async () => {
  const input = {
    ...selectApplication(startingInstallation, "board").selection,
    app: { kind: "board", backend: "postgres" } as const,
    plugins: ["multi-agent"],
  };
  const vercel = { ...input, hosting: { target: "vercel" as const } };
  expect(
    resolveInstallationSelection(vercel, catalog).issues.join(" ")
  ).toContain("managed Board");
  await rejects(planFromCatalog(vercel), /managed Board/u);
  const local = { ...input, hosting: { target: "self-hosted" as const } };
  expect(resolveInstallationSelection(local, catalog).issues).toEqual([]);
  await planFromCatalog(local);
});

test("connected Board owns sync integrations and leaves native capabilities to the running worker", async () => {
  const input = {
    ...selectApplication(startingInstallation, "board").selection,
    app: agentConnection({ kind: "board", backend: "managed" }, true),
    plugins: [],
  };
  await Promise.all(
    [
      { channels: ["slack" as const] },
      {
        agent: {
          model: "demo/worker",
          reasoning: "high" as const,
          defaultTools: false,
          approval: "never" as const,
          limits: { sessionTimeoutMs: 900 },
        },
      },
      { eve: ["memory/file"] },
      { eve: ["extension/agent-browser"] },
      { eve: ["integration/board-github", "integration/board-repository"] },
    ].map(async (change) => {
      const selection = { ...input, ...change };
      expect(
        resolveInstallationSelection(selection, catalog).issues.join(" ")
      ).toContain("worker project");
      await rejects(planFromCatalog(selection), /worker project/u);
    })
  );
  const sync = {
    ...input,
    eve: ["integration/board-slack", "integration/board-github"],
  };
  expect(resolveInstallationSelection(sync, catalog).issues).toEqual([]);
  await planFromCatalog(sync);
});

test("the native Board extension is portable and cannot replace Board's own mount", async () => {
  const extension = "extension/board";
  await Promise.all(
    (["chat", "none"] as const).map(async (app) => {
      const cli = await createSelectionFromFlags(".", {
        app,
        eveItem: [extension],
      });
      const { selection } = selectApplication(startingInstallation, app);
      const installed = replay({ ...selection, eve: [extension] });
      expect(resolveProject(installed).capabilities.native).toContain(
        extension
      );
      expect(resolveProject(cli).capabilities.native).toContain(extension);
      expect(installed.plugins).not.toContain("multi-agent");
    })
  );
  const board = {
    ...selectApplication(startingInstallation, "board").selection,
    eve: [extension],
  };
  expect(() => resolveInstallationSelection(board, catalog)).toThrow(
    /already supplies/u
  );
  expect(() =>
    readCreateInstallation({ appPreset: encodeAppPreset(board) })
  ).toThrow(/already supplies/u);
});

test("an existing agent is a web application choice shared by Create, CLI and recipe replay", async () => {
  const app = agentConnection(undefined, true);
  const cli = await createSelectionFromFlags(".", {
    app: "chat",
    connectAgent: true,
    channel: ["slack"],
    eveItem: ["extension/board"],
  });
  const selected = replay({
    ...startingInstallation,
    app,
    channels: ["slack"],
    eve: ["extension/board"],
  });
  const chatWeb = resolveInstallationSelection(
    { app, plugins: [], tools: [], gateway: "openai-compatible" },
    catalog
  );
  expect(chatWeb.infrastructure.appGateway).toBe(false);
  expect(
    setupRequirements(chatWeb).flatMap((entry) => entry.variables)
  ).not.toContain("OPENAI_COMPATIBLE_API_KEY");
  expect(
    resolveInstallationSelection(
      { app, plugins: ["ai-titles"], tools: [] },
      catalog
    ).infrastructure.appGateway
  ).toBe(true);
  expect(cli.app).toEqual(selected.app);
  expect(selected.app).toEqual({ kind: "chat", connectAgent: true });
  expect(resolveProject(cli).capabilities.native).toEqual(["extension/board"]);
  const away = selectApplication(selected, "none");
  expect(away.selection.app).toEqual({ kind: "none" });
  expect(
    selectApplication(away.selection, "chat", away.inactive).selection.app
  ).toEqual(app);
  expect(agentConnection(app, false)).toEqual({ kind: "chat" });
  const board = agentConnection({ kind: "board", backend: "postgres" }, true);
  const connected = await createSelectionFromFlags(".", {
    app: "board",
    boardBackend: "postgres",
    connectAgent: true,
  });
  expect(connected.app).toEqual(board);
  expect(replay(connected).app).toEqual(board);
  const remote = resolveInstallationSelection(
    connected,
    catalog
  ).infrastructure;
  expect(remote.workflows).toBe("external");
  const createVariables = setupRequirements(
    resolveInstallationSelection(connected, catalog)
  ).flatMap((row) => row.variables);
  const cliVariables = collectEnvChecklist({
    infrastructure: remote,
    auth: { github: true, google: false, vercel: false },
    gateway: "vercel",
  }).flatMap((row) => row.requirements.flatMap((item) => item.options.flat()));
  for (const variables of [createVariables, cliVariables]) {
    expect(variables).toContain("EVE_INTERNAL_ORIGIN");
    expect(variables).toContain("BOARD_WORKER_SECRET");
    expect(variables).not.toContain("EVE_GATEWAY_SECRET");
    expect(variables.join(" ")).not.toContain("AI_GATEWAY_API_KEY");
  }
  for (const plugin of ["ai-titles", "followup-suggestions"]) {
    const withGeneration = resolveInstallationSelection(
      { ...connected, plugins: [plugin] },
      catalog
    );
    expect(withGeneration.infrastructure.appGateway).toBe(true);
    expect(withGeneration.infrastructure.workflows).toBe("external");
    const keys = setupRequirements(withGeneration).flatMap(
      (row) => row.variables
    );
    expect(keys.join(" ")).toContain("AI_GATEWAY_API_KEY");
    expect(keys).not.toContain("EVE_GATEWAY_SECRET");
  }
  expect(remote.appSecrets).toEqual([
    "AUTH_SECRET",
    "BOARD_SECRET",
    "BOARD_WORKER_SECRET",
  ]);
  for (const choice of [cli, selected]) {
    const project = resolveInstallationSelection(choice, catalog);
    expect(project.infrastructure.workflows).toBe("external");
    expect(project.infrastructure.appSecrets).toContain("EVE_GATEWAY_SECRET");
    expect(
      setupRequirements(project).flatMap((row) => row.variables)
    ).toContain("EVE_INTERNAL_ORIGIN");
    expect(
      collectEnvChecklist({
        infrastructure: project.infrastructure,
        auth: { github: true, google: false, vercel: false },
        gateway: "vercel",
      }).flatMap((row) =>
        row.requirements.flatMap((item) => item.options.flat())
      )
    ).toContain("EVE_INTERNAL_ORIGIN");
  }
  for (const project of [
    { ...selected, app: agentConnection(selected.app, false) },
    { ...connected, app: agentConnection(board, false) },
  ]) {
    const plan = resolveInstallationSelection(project, catalog).infrastructure;
    expect(plan.workflows).not.toBe("external");
    expect(plan.appSecrets).toContain("EVE_GATEWAY_SECRET");
  }
  for (const preset of setupPresets) {
    expect(applySetupPreset(connected, preset).app).toMatchObject({
      kind: "board",
      connectAgent: true,
    });
    expect(applySetupPreset(selected, preset).app).toMatchObject({
      kind: "chat",
      connectAgent: true,
    });
  }
  const managed = selectBackend(connected, "managed").selection;
  const local = selectHostingTarget(managed, "self-hosted");
  expect(local.selection.app).toEqual(board);
  const returned = selectHostingTarget(
    { ...local.selection, app: agentConnection(local.selection.app, false) },
    "vercel",
    local.inactive
  );
  expect(returned.selection.app).toEqual({ kind: "board", backend: "managed" });
  expect(agentConnection(board, false)).toEqual({
    kind: "board",
    backend: "postgres",
  });
  await rejects(
    createSelectionFromFlags(".", { app: "none", connectAgent: true }),
    /requires a web application/u
  );
  expect(() =>
    installationSelectionSchema.parse({
      app: { kind: "none", connectAgent: true },
    })
  ).toThrow();
});

test("standalone shows the CLI model without pinning the selection", () => {
  const plan = resolveInstallationSelection(
    installationSelectionSchema.parse({ app: { kind: "none" } }),
    []
  );
  expect(plan.defaultModel).toBe("openai/gpt-5-mini");
  expect(renderAgentConfiguration(plan.selection.agent).source).toContain(
    `model: ${JSON.stringify(plan.defaultModel)}`
  );
  expect(plan.exportable?.app?.kind).toBe("none");
  expect(plan.exportable?.agent?.model).toBeUndefined();
  expect(plan.exportable?.gateway).toBeUndefined();
});

test.each(["none", "board"] as const)(
  "%s rejects explicit conversation allowlists",
  (kind) => {
    const requested = { app: { kind, modelIds: ["test/only"] } };
    expect(installationSelectionSchema.safeParse(requested).success).toBe(
      false
    );
    expect(() =>
      readCreateInstallation({ installation: JSON.stringify(requested) })
    ).toThrow(/modelIds/u);
  }
);

test("a Chat allowlist survives connection changes and CLI replay without configuring an agent", () => {
  const app = { kind: "chat" as const, modelIds: ["example/reasoning"] };
  const connected = agentConnection(app, true);
  const recipe = replay(
    installationSelectionSchema.parse({
      app: connected,
      plugins: [],
      gateway: "vercel",
    })
  );
  expect(recipe.app).toEqual({ ...app, connectAgent: true });
  expect(recipe.agent).toBeUndefined();
  expect(agentConnection(recipe.app, false)).toEqual(app);
  expect(
    installationSelectionSchema.safeParse({ agent: { modelIds: app.modelIds } })
      .success
  ).toBe(false);
});
