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
            contractVersion: 4,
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
  assert.equal(catalog.title, "acme-studio");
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
        "acme-studio",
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

void test("EVE's plain analytics example works with full and sparse shadcn indexes", async () => {
  const url = "https://registry.example/r/registry.json";
  const item = {
    name: "analytics",
    type: "registry:item",
    files: [
      {
        type: "registry:file",
        path: "registry/analytics.ts",
        target: "agent/extensions/analytics.ts",
        content: 'throw new Error("never execute this")',
      },
    ],
  };
  await Promise.all(
    [true, false].map(async (sparse) => {
      const requests: string[] = [];
      const result = await discoverRegistry(
        { url, namespace: sparse ? "@acme" : undefined },
        async (address) => {
          requests.push(address);
          return await Promise.resolve(
            address === url
              ? {
                  items: [sparse ? { name: item.name, type: item.type } : item],
                }
              : item
          );
        }
      );
      assert.ok("catalog" in result);
      const address = "https://registry.example/r/analytics.json";
      assert.deepEqual(requests, sparse ? [url, address] : [url]);
      assert.deepEqual(
        result.catalog.eve.map(({ id, category }) => [id, category]),
        [[sparse ? "@acme/analytics" : address, "extension"]]
      );
      assert.deepEqual(result.catalog.chatjs, []);
      assert.doesNotMatch(
        JSON.stringify(result),
        /never execute this|analytics\.ts/u
      );
    })
  );
});

void test("native sibling exports support shadcn project targets and skip hidden payloads", async () => {
  const url = "https://registry.example/r/registry.json";
  const entries = ["analysis-eve", "internal", "unsafe"].map((name) => ({
    name,
    type: "registry:item",
  }));
  const result = await discoverRegistry({ url }, async (address) => {
    if (address === url) {
      return await Promise.resolve({ items: entries });
    }
    const name = address.slice(url.lastIndexOf("/") + 1, -5);
    return await Promise.resolve({
      name,
      type: "registry:item",
      files: [
        {
          target:
            name === "unsafe"
              ? "~/agent/../bad.ts"
              : "~/agent/extensions/analysis.ts",
        },
      ],
      meta: name === "internal" ? { eve: { hidden: true } } : undefined,
    });
  });
  assert.ok("catalog" in result);
  assert.deepEqual(
    result.catalog.eve.map(({ id, category }) => [id, category]),
    [["https://registry.example/r/analysis-eve.json", "extension"]]
  );
});

void test("an item name alone cannot turn UI files or unsafe targets into a native capability", async () => {
  const items = [
    {
      name: "tool/button",
      type: "registry:item",
      files: [{ target: "components/button.tsx" }],
    },
    { name: "other/unknown", type: "registry:item" },
    { name: "tool/empty", type: "registry:item" },
    {
      name: "secret",
      type: "registry:item",
      files: [{ target: "agent/.env.local" }],
    },
    {
      name: "escape",
      type: "registry:item",
      files: [{ target: "agent/../outside.ts" }],
    },
    {
      name: "mixed",
      type: "registry:item",
      files: [{ target: "agent/hooks/demo.ts" }, { target: "app/page.tsx" }],
    },
  ];
  const url = "https://registry.example/r/registry.json";
  const result = await discoverRegistry(
    { url },
    async (address) =>
      await Promise.resolve(
        address === url
          ? { items }
          : items.find((item) => address.endsWith(`/${item.name}.json`))
      )
  );
  assert.deepEqual(result, { error: "unsupported" });
});

void test("preserves registry names independently of item IDs", async () => {
  const source = { url: "https://registry.example/registry.json" };
  const result = await discoverRegistry(
    source,
    async () =>
      await Promise.resolve({
        name: "AI/ML API",
        items: [{ name: "tool/search" }],
      })
  );
  assert.ok("catalog" in result);
  assert.equal(result.catalog.title, "AI/ML API");
  assert.equal(result.catalog.eve[0].source, "AI/ML API");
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
  const integrations = { chat: "sidebar", board: "threads" };
  const items = [
    {
      name: "finder",
      type: "registry:item",
      meta: { chatjs: { kind: "plugin", id: "finder", apps: integrations } },
    },
    ...Object.entries(integrations).map(([requiresApp, name]) => ({
      name,
      type: "registry:item",
      meta: {
        boardPreview: requiresApp === "board" ? "agent-reply" : undefined,
        chatjs: {
          kind: "plugin",
          id: "finder",
          requiresApp,
          contractVersion: 4,
          files: ["chatjs/plugins/finder/chat.slots.tsx"],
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
