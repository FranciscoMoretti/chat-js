import { applications, webApplicationIds, pluginIssue } from "../applications";
import { defaultAgentConfiguration } from "../agent-configuration";
import { expect, test } from "bun:test";
import {
  installationCatalog,
  resolveInstallationSelection,
} from "../installation-catalog";
import type { InstallationCatalogItem } from "../installation-catalog";
import { registryItems } from "../registry-items";
import { storageItems } from "./storage/items";
import { registry } from "../registry";

const catalog = installationCatalog([...registryItems, ...storageItems]);
const minimal = {
  gateway: "vercel",
  plugins: [],
  tools: [],
  storage: { source: "vercel-blob", options: {} },
};

test("provider item aliases resolve to canonical IDs without changing the request", () => {
  const input = {
    ...minimal,
    gateway: "@chatjs/vercel-gateway",
    storage: { source: "vercel-blob-storage", options: {} },
    sandbox: "vercel-sandbox",
  };
  const result = resolveInstallationSelection(input, catalog);

  expect(result.requested).toEqual(input);
  expect(result.selection).toEqual({ ...minimal, sandbox: "vercel" });
  expect(result.issues).toEqual([]);
});

test("the web catalog and packaged registry describe exactly the same choices", () => {
  const sorted = (items: typeof catalog) =>
    items.toSorted((a, b) => a.name.localeCompare(b.name));
  expect(sorted(catalog)).toEqual(sorted(installationCatalog(registry.items)));
});

test("empty choices stay empty; backend plugins do not require preview implementations", () => {
  expect(resolveInstallationSelection(minimal, catalog).selection).toEqual(
    minimal
  );
  for (const item of catalog) {
    const { definition } = item;
    if (definition?.kind !== "plugin") {
      continue;
    }
    const id = webApplicationIds.find(
      (app) => pluginIssue(applications[app], definition) === undefined
    );
    if (!id) {
      throw new Error(`No host registered for ${item.name}`);
    }
    const app = applications[id].selection.parse({ kind: id });
    const result = resolveInstallationSelection(
      {
        ...minimal,
        app,
        plugins: [definition.id],
        ...(definition.nativeTool && { eve: [definition.nativeTool.source] }),
        ...(applications[id].infrastructure.sandbox && { sandbox: "vercel" }),
        storage:
          applications[id].infrastructure.files && !("backend" in app)
            ? minimal.storage
            : undefined,
      },
      catalog
    );
    expect(result.issues).toEqual([]);
    expect(result.selection.plugins).toContain(definition.id);
  }
});

test("research does not infer application dependencies", () => {
  const requested = { ...minimal, tools: ["deep-research"] };
  const result = resolveInstallationSelection(requested, catalog);
  expect(result.issues).toEqual([]);
  expect(result.selection.tools).toEqual(["deep-research"]);
  expect(result.requested.tools).toEqual(["deep-research"]);
  expect(result.reasons["attach-workspace-file"]).toBeUndefined();
  expect(requested.tools).toEqual(["deep-research"]);
  expect(
    resolveInstallationSelection({ ...requested, tools: [] }, catalog).selection
      .tools
  ).toEqual([]);
});

test("provider requirements block invalid installs without changing user choices", () => {
  const requested = {
    ...minimal,
    plugins: ["attachment-uploads"],
    sandbox: "docker",
    storage: { source: "memory", options: {} },
  };
  const result = resolveInstallationSelection(requested, catalog);
  expect(result.issues.join(", ")).not.toContain("persistent sandbox");
  expect(result.issues.join(", ")).toContain("persistent storage");
  expect(result.selection.sandbox).toBe("docker");
  expect(
    resolveInstallationSelection(
      { ...minimal, gateway: "openrouter", tools: ["generate-video"] },
      catalog
    ).issues.join(", ")
  ).toContain("video generation");
});

test("unknown entries and private storage options fail closed", () => {
  expect(
    resolveInstallationSelection(
      { ...minimal, plugins: ["unknown"] },
      catalog
    ).issues.join(", ")
  ).toContain("Unknown plugin");
  expect(
    resolveInstallationSelection(
      {
        ...minimal,
        storage: {
          source: "s3",
          options: { secretAccessKey: "not-a-real-key" },
        },
      },
      catalog
    ).issues.join(", ")
  ).toContain("environment variables");
});

test("native default tools do not require a ChatJS sandbox provider", () => {
  const missing = resolveInstallationSelection(
    { ...minimal, agent: { ...defaultAgentConfiguration, defaultTools: true } },
    catalog
  );
  expect(missing.issues).toEqual([]);
  const enabled = resolveInstallationSelection(
    {
      ...minimal,
      agent: { ...defaultAgentConfiguration, defaultTools: true },
      sandbox: "vercel",
    },
    catalog
  );
  expect(enabled.issues).toEqual([]);
});

test("Slack can use native sandbox tools", () => {
  const result = resolveInstallationSelection(
    {
      ...minimal,
      eve: ["channel/slack"],
      sandbox: "vercel",
      agent: { ...defaultAgentConfiguration, defaultTools: true },
    },
    catalog
  );
  expect(result.issues).toEqual([]);
});

test("native portable capabilities need no application services and cannot duplicate an application provider", () => {
  const portable = resolveInstallationSelection(
    { ...minimal, eve: ["@chatjs/deep-research"] },
    catalog
  );
  expect(portable.issues).toEqual([]);
  expect(portable.selection.tools).toEqual([]);
  expect(portable.selection.plugins).toEqual([]);
  const duplicate = resolveInstallationSelection(
    { ...minimal, eve: ["@chatjs/deep-research"], tools: ["deep-research"] },
    catalog
  );
  expect(duplicate.issues).toContain(
    "deep-research is selected through EVE and through application features. Choose one installation for this capability."
  );
});

test("old and current presets resolve to the storage adapter's typed options", () => {
  for (const [source, input, options] of [
    ["netlify-blobs", { "store name": "uploads" }, { name: "uploads" }],
    [
      "ftp",
      { host: "localhost", port: "21", root: "/" },
      { host: "localhost", port: 21, root: "/" },
    ],
    [
      "s3",
      { bucket: "uploads", region: "eu-west-1" },
      { bucket: "uploads", region: "eu-west-1" },
    ],
  ] as const) {
    const result = resolveInstallationSelection(
      { ...minimal, storage: { source, options: input } },
      catalog
    );
    expect(result.issues).toEqual([]);
    expect(result.selection.storage?.options).toEqual(options);
  }
  const invalid = resolveInstallationSelection(
    {
      ...minimal,
      storage: {
        source: "sftp",
        options: { host: "localhost", port: 70_000, root: "/" },
      },
    },
    catalog
  );
  expect(invalid.issues.join(" ")).toContain("65535");
});

const externalPlugin = (
  index: string,
  id: string,
  requiresPlugins?: string[],
  dependencies: string[] = []
): InstallationCatalogItem => {
  const registryUrl = `https://registries.example/${index}/registry.json`;
  return {
    address: new URL(`${id}.json`, registryUrl).href,
    registryUrl,
    source: "Shared Registry Name",
    name: id,
    title: id,
    description: "",
    dependencies,
    definition: {
      id,
      contractVersion: 4,
      kind: "plugin",
      files: [],
      requiresPlugins,
    },
  };
};
test("external plugin dependencies resolve to item URLs rather than shared display names", () => {
  const old = externalPlugin("v1", "foundation");
  const latest = externalPlugin("v2", "foundation");
  const dependent = externalPlugin("v2", "workflow", ["foundation"]);
  const input = {
    ...minimal,
    plugins: ["https://registries.example/v2/workflow.json"],
  };
  const resolve = (item: InstallationCatalogItem) =>
    resolveInstallationSelection(input, [...catalog, old, latest, item]);
  // A required ID never authorizes installing an item from a registry.
  const undeclared = resolve(dependent);
  expect(undeclared.issues).toEqual([
    "workflow requires installed plugin: foundation. Select an explicit source for each missing plugin.",
  ]);
  expect(undeclared.exportable).toBeNull();
  expect(undeclared.selection.plugins).toEqual(input.plugins);
  const sameRegistry = resolve({
    ...dependent,
    dependencies: ["https://registries.example/v2/foundation.json"],
  });
  expect(sameRegistry.issues).toEqual([]);
  expect(sameRegistry.selection.plugins).toEqual([
    "https://registries.example/v2/workflow.json",
    "https://registries.example/v2/foundation.json",
  ]);
  const explicitDependency = resolve({
    ...dependent,
    dependencies: ["https://registries.example/v1/foundation.json"],
  });
  expect(explicitDependency.issues).toEqual([]);
  expect(explicitDependency.selection.plugins).toEqual([
    "https://registries.example/v2/workflow.json",
    "https://registries.example/v1/foundation.json",
  ]);
});
