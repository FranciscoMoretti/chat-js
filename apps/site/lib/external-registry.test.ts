import { builtInGateways } from "../../../packages/registry/src/gateways/catalog";
import { builtInSandboxes } from "../../../packages/registry/src/sandboxes/catalog";
import assert from "node:assert/strict";
import { test } from "node:test";
import { discoverRegistry } from "./external-registry";
import { isPublicRegistryAddress } from "./public-registry-fetch";
import { registrySourceSchema } from "../../../packages/registry/registry-source";

void test("registry discovery only connects to public address ranges", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.1.1",
    "100.64.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "2002:7f00:1::1",
  ]) {
    assert.equal(isPublicRegistryAddress(address), false);
  }
  for (const address of ["1.1.1.1", "2606:4700:4700::1111"]) {
    assert.equal(isPublicRegistryAddress(address), true);
  }
});

void test("discovers native categories and ChatJS dependency metadata without loading sources", async () => {
  const source = registrySourceSchema.parse({
    url: "https://registry.example/index/registry.json",
    namespace: "@acme",
    itemTemplate: "https://registry.example/items/{name}.json",
  });
  const values = new Map<string, unknown>([
    [
      source.url,
      {
        name: "acme-studio",
        items: [
          {
            name: "observation/search",
            title: "Search",
            meta: { eve: { docs: "/guide" } },
          },
          { name: "tool/hidden", meta: { eve: { hidden: true } } },
          { name: "draw", type: "registry:item" },
          { name: "draw", type: "registry:item" },
          { name: "button", type: "registry:ui" },
          { name: "bad-viewer", type: "registry:item" },
        ],
      },
    ],
    [
      "https://registry.example/items/bad-viewer.json",
      {
        name: "bad-viewer",
        meta: {
          chatjs: {
            kind: "plugin",
            id: "bad-viewer",
            contractVersion: 3,
            requiresCapabilities: ["file-viewer-actions"],
            files: ["chatjs/plugins/bad-viewer/conversation/submit.ts"],
          },
        },
      },
    ],
    [
      "https://registry.example/items/draw.json",
      {
        name: "draw",
        title: "Draw",
        files: [{ content: "source" }],
        registryDependencies: ["https://registry.example/items/renderer.json"],
        meta: {
          chatjs: {
            id: "draw",
            kind: "tool",
            tools: [{ toolExport: "draw" }],
            contractVersion: 1,
          },
        },
      },
    ],
    [
      "https://registry.example/items/renderer.json",
      {
        name: "renderer",
        registryDependencies: ["@chatjs/image-viewer"],
      },
    ],
  ]);
  const fetchJson = async (url: string): Promise<unknown> => {
    if (!values.has(url)) {
      throw new Error(`Unexpected request to ${url}`);
    }
    return await Promise.resolve(values.get(url));
  };
  const result = await discoverRegistry(source, fetchJson);
  assert.ok("catalog" in result);
  const { catalog } = result;
  assert.equal(catalog.title, "Acme Studio");
  assert.equal(catalog.skipped, 1);
  assert.deepEqual(
    catalog.eve.map(({ id, category, source: registry, docs }) => [
      id,
      category,
      registry,
      docs,
    ]),
    [
      [
        "@acme/observation/search",
        "observation",
        "Acme Studio",
        "https://registry.example/guide",
      ],
    ]
  );
  assert.deepEqual(
    catalog.chatjs.map(({ address, dependencies }) => [address, dependencies]),
    [
      [
        "https://registry.example/items/draw.json",
        ["https://registry.example/items/renderer.json"],
      ],
      ["https://registry.example/items/renderer.json", ["image-viewer"]],
    ]
  );
  assert.doesNotMatch(JSON.stringify(result), /"files"/u);
});

void test("uses the publisher's display title when supplied", async () => {
  const result = await discoverRegistry(
    { url: "https://registry.example/registry.json" },
    async () =>
      await Promise.resolve({
        name: "acme-studio",
        title: "AcmeStudio",
        items: [{ name: "tool/search" }],
      })
  );
  assert.ok("catalog" in result);
  assert.equal(result.catalog.title, "AcmeStudio");
  assert.equal(result.catalog.eve[0].source, "AcmeStudio");
});

void test("reports an empty index separately from an item URL or an unavailable registry", async () => {
  const source = { url: "https://registry.example/registry.json" };
  assert.deepEqual(
    await discoverRegistry(
      source,
      async () => await Promise.resolve({ items: [] })
    ),
    { error: "empty" }
  );
  assert.deepEqual(
    await discoverRegistry(
      source,
      async () => await Promise.resolve({ name: "only-an-item" })
    ),
    { error: "unsupported" }
  );
  assert.deepEqual(
    await discoverRegistry(
      source,
      async () => await Promise.reject(new Error("unavailable"))
    ),
    { error: "unavailable" }
  );
});

void test("provider-only registries expose validated metadata and discard runtime files", async () => {
  const source = { url: "https://registry.example/r/registry.json" };
  const providers = [
    ...builtInGateways.slice(0, 1),
    ...builtInSandboxes.slice(0, 1),
  ];
  await Promise.all(
    providers.map(async (provider) => {
      const result = await discoverRegistry(
        source,
        async (url) =>
          await Promise.resolve(
            url === source.url
              ? { items: [{ name: provider.name, type: provider.type }] }
              : {
                  ...provider,
                  files: [{ content: 'throw new Error("external source")' }],
                }
          )
      );
      assert.ok("catalog" in result);
      assert.equal(
        result.catalog.chatjs[0]?.definition?.kind,
        provider.meta.chatjs.kind
      );
      assert.equal(
        result.catalog.chatjs[0]?.address,
        new URL(`${provider.name}.json`, source.url).href
      );
      assert.ok(!JSON.stringify(result.catalog).includes("external source"));
    })
  );
});

void test("mixed indexes leave file storage to the Files SDK catalog", async () => {
  const source = { url: "https://studio.example/registry.json" };
  const [sandbox] = builtInSandboxes;
  const storage = {
    name: "extra-storage",
    type: "registry:item",
    meta: { chatjs: { contractVersion: 1, kind: "storage", id: "extra" } },
  };
  const items = [sandbox, storage];
  const result = await discoverRegistry(
    source,
    async (url) =>
      await Promise.resolve(
        url === source.url
          ? { items }
          : items.find((item) => url.endsWith(`/${item.name}.json`))
      )
  );
  assert.ok("catalog" in result);
  assert.deepEqual(
    result.catalog.chatjs.map((item) => item.name),
    [sandbox.name]
  );
});

void test("external selectors expose only the concrete host descriptors in Create", async () => {
  const source = registrySourceSchema.parse({
    url: "https://registry.example/registry.json",
  });
  const integrations = { conversation: "sidebar", board: "threads" };
  const items = [
    {
      name: "finder",
      type: "registry:item",
      meta: { chatjs: { kind: "plugin", id: "finder", integrations } },
    },
    ...Object.entries(integrations).map(([requiresHost, name]) => ({
      name,
      type: "registry:item",
      meta: {
        boardPreview: requiresHost === "board" ? "agent-reply" : undefined,
        chatjs: {
          kind: "plugin",
          id: "finder",
          requiresHost,
          contractVersion: 3,
          files: ["chatjs/plugins/finder/app-ui.ts"],
        },
      },
      files: [{ content: 'throw new Error("Must never run");' }],
    })),
  ];
  const result = await discoverRegistry(
    source,
    async (url) =>
      await Promise.resolve(
        url === source.url
          ? { items }
          : items.find((item) => url.endsWith(`/${item.name}.json`))
      )
  );
  assert.ok("catalog" in result);
  assert.equal(result.catalog.skipped, 0);
  assert.deepEqual(
    result.catalog.chatjs.map((item) => item.address),
    [
      "https://registry.example/sidebar.json",
      "https://registry.example/threads.json",
    ]
  );
  assert.deepEqual(
    result.catalog.chatjs.map((item) => item.boardPreview),
    [undefined, "agent-reply"]
  );
  assert.ok(!JSON.stringify(result.catalog).includes("Must never run"));
});
