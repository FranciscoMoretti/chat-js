import { expect, test } from "bun:test";
import { defaultAgentConfiguration } from "../agent-configuration";
import { installationSelectionSchema } from "../installation";
import { selectApplication, selectGateway } from "../project-configuration";
import {
  registrySelections,
  removeRegistry,
  trackRegistrySelections,
} from "../project-registries";

const url = "https://studio.example/r/";
const gateway = `${url}gateway.json`;
const sandbox = `${url}sandbox.json`;
const tool = `${url}tool.json`;
const plugin = `${url}plugin.json`;
const native = "@studio/lookup";
const manual = "@studio/custom";
const other = "https://other.example/plugin.json";
const source = {
  url: `${url}registry.json`,
  namespace: "@studio",
  selected: [gateway, sandbox, tool, plugin, native],
};
const second = {
  url: "https://other.example/registry.json",
  selected: [other],
};
const original = {
  ...defaultAgentConfiguration,
  model: "original",
  compaction: { model: "original" },
};
const chat = installationSelectionSchema.parse({
  gateway: "vercel",
  app: { kind: "chat", modelIds: ["original"] },
  agent: original,
  sandbox,
  tools: [tool],
  plugins: [plugin, "search", other],
  eve: [native, manual],
  eveRegistries: { "@studio": `${url}{name}.json` },
  registrySources: [source, second],
});

test("offline edits preserve registry ownership across starters, and removal forgets only that source", () => {
  const changed = selectGateway(chat, gateway);
  const external = {
    ...changed.selection,
    agent: { ...original, model: "studio" },
    app: { kind: "chat" as const, modelIds: ["studio"] },
  };
  const board = selectApplication(external, "board", changed.inactive);
  const standalone = selectApplication(board.selection, "none", board.inactive);
  const draft = trackRegistrySelections(
    standalone.selection,
    { ...standalone.selection, channels: ["slack"] },
    standalone.inactive,
    []
  );
  const [saved] = draft.registrySources ?? [];
  expect(saved).toEqual(source);
  expect(registrySelections(draft, standalone.inactive, saved)).toEqual(
    source.selected
  );
  const removed = removeRegistry(draft, saved, standalone.inactive);
  expect(standalone.inactive.apps?.chat?.plugins).toContain(plugin);
  expect(removed.selection.gateway).toBeUndefined();
  expect(removed.inactive.gatewayModels).toBeUndefined();
  const restored = selectApplication(
    removed.selection,
    "chat",
    removed.inactive
  );
  expect(installationSelectionSchema.parse(restored.selection)).toMatchObject({
    gateway: "vercel",
    agent: original,
    app: chat.app,
    sandbox: "default",
    tools: [],
    plugins: ["search", other],
    channels: ["slack"],
    eve: [manual],
    eveRegistries: chat.eveRegistries,
    registrySources: [second],
  });
});

test("removing a registry on Board drops parked EVE items and their unused namespace", () => {
  const board = selectApplication({ ...chat, eve: [native] }, "board");
  expect(board.inactive.eve).toEqual([{ id: native, index: 0 }]);
  const removed = removeRegistry(board.selection, source, board.inactive);
  const restored = selectApplication(
    removed.selection,
    "chat",
    removed.inactive
  );
  expect(restored.selection.eve).toBeUndefined();
  expect(restored.selection.eveRegistries).toBeUndefined();
  expect(restored.selection.plugins).toEqual(["search", other]);
});

test("switching gateways retains ownership of saved model choices until registry removal", () => {
  const switched = selectGateway({ ...chat, gateway }, "vercel");
  const draft = trackRegistrySelections(
    chat,
    switched.selection,
    switched.inactive,
    []
  );
  const [saved] = draft.registrySources ?? [];
  expect(saved.selected).toContain(gateway);
  expect(registrySelections(draft, switched.inactive, saved)).not.toContain(
    gateway
  );
  const removed = removeRegistry(draft, saved, switched.inactive);
  expect(removed.inactive.gatewayModels).toBeUndefined();
  expect(removed.selection.gateway).toBe("vercel");
});

test("adding a registry does not claim a preexisting manually configured item", () => {
  const current = { ...chat, registrySources: [{ url: source.url }] };
  const tracked = trackRegistrySelections(
    current,
    { ...current, gateway },
    {},
    [{ source, listed: [gateway, plugin], eve: [] }]
  );
  const [saved] = tracked.registrySources ?? [];
  expect(saved.selected).toEqual([gateway]);
  expect(removeRegistry(tracked, saved).selection.plugins).toContain(plugin);
});
