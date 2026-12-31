import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { expect, test } from "bun:test";
import { classifyImport, inventoryFiles, targetPath } from "./file-ownership";
import { installationItems, itemClaims } from "./installation-ownership";
import {
  importBindings,
  localImportTarget,
  resolveImports,
} from "./ownership-imports";
import { demoInstallation } from "../installation";
import { registry } from "../registry";
import { shouldCopyChatAppFile } from "../../cli/src/helpers/scaffold-content";
import {
  optionalImplementationFiles,
  browserViolations,
  commandViolations,
  canReadGatewaySecret,
  crossingStatus,
} from "./ownership-policy";

test("ownership follows explicit targets even outside plugin directories", () => {
  const inventory = inventoryFiles(
    ["lib/auth.ts", "app/api/plugin/route.ts"],
    [
      {
        owner: "plugin",
        source: "src/plugin/route.ts",
        target: "~/app/api/plugin/route.ts",
      },
    ]
  );
  expect(inventory).toEqual([
    {
      path: "app/api/plugin/route.ts",
      kind: "installable",
      owners: ["plugin"],
      sources: ["src/plugin/route.ts"],
    },
    { path: "lib/auth.ts", kind: "core", owners: [], sources: [] },
  ]);
});

test("session identity ships with core even when MCP and research are omitted", () => {
  const claims = installationItems(registry.items, demoInstallation).flatMap(
    itemClaims
  );
  const identity = "lib/eve/session-identity.ts";
  const record = inventoryFiles([identity], claims).find(
    (file) => file.path === identity
  );
  expect(record?.kind).toBe("core");
  expect(record?.owners).toEqual([]);
  expect(shouldCopyChatAppFile(identity)).toBe(true);
});

test("shared and missing targets remain visible instead of losing an owner", () => {
  expect(
    inventoryFiles(
      [],
      [
        { owner: "mcp", source: "identity.ts", target: "~/lib/identity.ts" },
        {
          owner: "research",
          source: "identity.ts",
          target: "~/lib/identity.ts",
        },
      ]
    )
  ).toEqual([
    {
      path: "lib/identity.ts",
      kind: "installable",
      owners: ["mcp", "research"],
      sources: ["identity.ts"],
    },
  ]);
});

test("targets cannot escape the application or disguise ownership", () => {
  for (const target of [
    "../secret",
    "~/../secret",
    "/secret",
    "C:\\secret",
    "C:/secret",
    "folder//file",
    "",
    "./file",
  ]) {
    expect(() => targetPath(target)).toThrow("Invalid installation target");
  }
});

test("selecting a provider does not claim alternative providers", () => {
  const items = installationItems(
    [
      {
        name: "chosen-gateway",
        type: "registry:item",
        registryDependencies: ["dropdown-menu", "@chatjs/shared"],
      },
      { name: "other-gateway", type: "registry:item" },
      {
        name: "shared",
        type: "registry:item",
        registryDependencies: ["@chatjs/chosen-gateway"],
      },
    ],
    { gateway: "chosen", plugins: [], tools: [] }
  );
  expect(items.map((item) => item.name)).toEqual(["chosen-gateway", "shared"]);
  expect(() =>
    installationItems([], { gateway: "unknown", plugins: [], tools: [] })
  ).toThrow("Unknown local registry item");
});

test("plugin descriptors are owned and implicit shadcn targets fail explicitly", () => {
  expect(
    itemClaims({
      name: "mcp",
      type: "registry:item",
      meta: { chatjs: { kind: "plugin" } },
    })
  ).toEqual([
    {
      owner: "mcp",
      source: "descriptor:mcp",
      target: "chatjs/plugins/mcp/plugin.json",
    },
  ]);
  expect(() =>
    itemClaims({
      name: "implicit",
      type: "registry:item",
      files: [{ path: "unknown.ts", type: "registry:component" }],
    })
  ).toThrow("Missing explicit target");
});

test("crossings preserve direction and distinguish another installable", () => {
  const core = {
    path: "core.ts",
    kind: "core" as const,
    owners: [],
    sources: [],
  };
  const plugin = {
    path: "plugin.ts",
    kind: "installable" as const,
    owners: ["plugin"],
    sources: [],
  };
  const other = { ...plugin, path: "other.ts", owners: ["other"] };
  expect(classifyImport(core, plugin)).toBe("core-to-installable");
  expect(classifyImport(plugin, core)).toBe("installable-to-core");
  expect(classifyImport(plugin, other)).toBe("cross-installable");
  expect(classifyImport(plugin, plugin)).toBeNull();
  expect(classifyImport(core, core)).toBeNull();
  expect(crossingStatus(plugin, other, false, [])).toBe("needs-review");
  expect(
    crossingStatus(plugin, other, false, [
      {
        name: "plugin",
        type: "registry:item",
        registryDependencies: ["@chatjs/other"],
      },
    ])
  ).toBe("declared-dependency");
  expect(crossingStatus(plugin, core, false, [])).toBe("needs-review");
  expect(
    crossingStatus(
      plugin,
      { ...core, path: "lib/eve/session-identity.ts" },
      false,
      [],
      "isAccountSession"
    )
  ).toBe("application-contract");
});

test("static, type-only, re-export and lazy dependencies are inspected without parsing comments", () => {
  const source = `
    // import hidden from '@/not-an-import';
    import type { A } from '@/contracts';
    export { value } from './internal';
    const lazy = import('./lazy');
    type Value = import('./types').Value;
    const module = require('./required');
    import external from 'react';
  `;
  expect([...importBindings(source, "fixture.ts").imports.keys()]).toEqual([
    "@/contracts",
    "./internal",
    "./lazy",
    "./types",
    "./required",
  ]);
});

test("Windows import targets match inventory keys and retain local-only filtering", () => {
  const inventory = inventoryFiles(["lib/core.ts", "styles/theme.css"], []);
  const paths = new Set(inventory.map((file) => file.path));
  expect(paths.has(localImportTarget("lib\\core.ts") ?? "")).toBe(true);
  expect(paths.has(localImportTarget("styles\\theme.css") ?? "")).toBe(true);
  for (const external of [
    "D:\\external\\outside.ts",
    "/external/outside.ts",
    "../outside.ts",
    "..\\outside.ts",
    "..",
    "node_modules\\pkg\\index.ts",
    "nested/node_modules/pkg/index.ts",
  ]) {
    expect(localImportTarget(external)).toBeUndefined();
  }
});

test("resolver emits inventory-compatible edges and excludes outside modules", async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-imports-"));
  const root = path.join(temporary, "app");
  try {
    await mkdir(path.join(root, "lib"), { recursive: true });
    await Promise.all([
      writeFile(path.join(root, "lib/core.ts"), "export const value = 1;"),
      writeFile(path.join(root, "lib/theme.css"), "body {}"),
      writeFile(path.join(temporary, "outside.ts"), "export const value = 2;"),
    ]);
    const result = resolveImports(
      path.join("lib", "entry.ts"),
      `
      import { value } from "./core";
      import "./theme.css";
      export type { Contract as Renamed } from "@host/core/types";
      import { value as outside } from "../../outside";
    `,
      root,
      {
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        paths: { "@host/*/types": [path.join(root, "lib", "*")] },
      }
    );
    expect(result).toEqual({
      edges: [
        {
          from: "lib/entry.ts",
          to: "lib/core.ts",
          names: ["value"],
          runtime: true,
        },
        {
          from: "lib/entry.ts",
          to: "lib/theme.css",
          names: ["*"],
          runtime: true,
        },
        {
          from: "lib/entry.ts",
          to: "lib/core.ts",
          names: ["Contract"],
          runtime: false,
        },
      ],
      unresolved: [],
    });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("a public primitive does not grant access to application tables or services", () => {
  const [feature] = inventoryFiles(
    [],
    [
      {
        owner: "sample",
        source: "source.ts",
        target: "~/chatjs/plugins/sample/ui.ts",
      },
    ]
  );
  const status = (file: string) =>
    crossingStatus(
      feature,
      inventoryFiles([file], [])[0],
      false,
      [],
      "MessageActions"
    );
  expect(status("components/ui/button.tsx")).toBe("shared-primitive");
  expect(status("integrations/chat/slots.tsx")).toBe("application-contract");
  expect(status("components/chat/chat-sidebar.tsx")).toBe("needs-review");
  expect(status("lib/db/schema.ts")).toBe("needs-review");
  expect(status("lib/db/client.ts")).toBe("needs-review");
  const [schema] = inventoryFiles(["lib/db/schema.ts"], []);
  expect(
    crossingStatus(
      { ...feature, path: "chatjs/plugins/sample/sample-schema.ts" },
      schema,
      false,
      [],
      "eveChat"
    )
  ).toBe("application-contract");
  expect(crossingStatus(feature, schema, false, [], "eveChat")).toBe(
    "needs-review"
  );
  const schemaFile = {
    ...feature,
    path: "chatjs/plugins/sample/sample-schema.ts",
  };
  expect(
    crossingStatus(schemaFile, schema, false, [], "eveChat", "board")
  ).toBe("needs-review");
  expect(crossingStatus(schemaFile, schema, false, [], "user", "board")).toBe(
    "application-contract"
  );
  const [client] = inventoryFiles(["lib/db/client.ts"], []);
  const query = { ...feature, path: "chatjs/plugins/sample/db/queries.ts" };
  for (const name of ["getDb", "Database"]) {
    expect(crossingStatus(query, client, false, [], name)).toBe(
      "application-contract"
    );
  }
  expect(crossingStatus(query, client, false, [], "createPostgresPool")).toBe(
    "needs-review"
  );
  const [cleanup] = inventoryFiles(["lib/eve/local-deletion-available.ts"], []);
  expect(
    crossingStatus(feature, cleanup, false, [], "localCleanupAvailable")
  ).toBe("application-contract");
  expect(
    crossingStatus(feature, cleanup, false, [], "localDeletionAvailable")
  ).toBe("needs-review");
  expect(
    browserViolations(["ui.ts"], new Map([["ui.ts", [cleanup.path]]]))
  ).toHaveLength(1);
  expect(status("lib/private.ts")).toBe("needs-review");
});

test("an interface never exposes sibling exports, including renamed or indirect imports", () => {
  const [feature] = inventoryFiles(
    [],
    [{ owner: "sample", source: "src", target: "chatjs/plugins/sample/ui.ts" }]
  );
  const [history] = inventoryFiles(["components/eve/eve-history-list.tsx"], []);
  const source = `
    import { ConversationList as List, type ConversationPage as Page } from "./history";
    export { EveHistoryList as Sibling } from "./history";
    type Private = import("./history").Hidden;
    export * from "./history";
    import * as namespace from "./other";
    import("./lazy");
    require(variable);
  `;
  const { imports } = importBindings(source, "ui.ts");
  const status = (name: string) =>
    crossingStatus(feature, history, false, [], name);
  expect([...(imports.get("./history") ?? [])].map(status)).toEqual([
    "application-contract",
    "application-contract",
    "needs-review",
    "needs-review",
    "needs-review",
  ]);
  expect(imports.get("./other")).toEqual(new Set(["*"]));
  expect(imports.get("./lazy")).toEqual(new Set(["*"]));
  expect(imports.has("./<computed-module>")).toBe(true);
});

test("only the designated scoped session integration may import gateway signing material", () => {
  const [signer] = inventoryFiles(
    [],
    [
      {
        owner: "scoped-sessions",
        source: "src",
        target: "chatjs/shared/chat/session-credentials.ts",
      },
    ]
  );
  expect(canReadGatewaySecret(signer)).toBe(true);
  expect(canReadGatewaySecret({ ...signer, owners: ["guest-chat"] })).toBe(
    false
  );
  expect(
    importBindings('process.env["EVE_GATEWAY_SECRET"]', "plugin.ts")
      .referencesGatewaySecret
  ).toBe(true);
  const [env] = inventoryFiles(["lib/eve/connection-env.ts"], []);
  expect(crossingStatus(signer, env, false, [], "getEveEnv")).toBe(
    "server-integration"
  );
  expect(
    crossingStatus(
      { ...signer, owners: ["guest-chat"] },
      env,
      false,
      [],
      "getEveEnv"
    )
  ).toBe("needs-review");
  expect(
    crossingStatus(
      { ...signer, path: "chatjs/plugins/guest-chat/auth.ts" },
      env,
      false,
      [],
      "getEveEnv"
    )
  ).toBe("needs-review");
  expect(crossingStatus(signer, env, false, [], "*")).toBe("needs-review");
});

test("a supported operation does not publish its module or the underlying table", () => {
  const feature = {
    path: "chatjs/plugins/sample/queries.ts",
    kind: "installable" as const,
    owners: ["sample"],
    sources: [],
  };
  const status = (file: string, symbol: string) =>
    crossingStatus(feature, inventoryFiles([file], [])[0], false, [], symbol);
  expect(
    status("lib/conversations/owned-snapshot.ts", "readOwnedSnapshot")
  ).toBe("application-contract");
  expect(
    status("lib/eve/conversation-snapshot.ts", "readConversationSnapshot")
  ).toBe("needs-review");
  expect(status("lib/db/branch-visibility.ts", "getPublicBranch")).toBe(
    "needs-review"
  );
  expect(
    status("lib/conversations/shared-transcript.ts", "readSharedTranscript")
  ).toBe("application-contract");
  expect(status("lib/conversations/contracts.ts", "conversationFields")).toBe(
    "needs-review"
  );
  expect(
    status("lib/conversations/contracts.ts", "multiModelCreationInput")
  ).toBe("application-contract");
  expect(status("lib/db/owned-branches.ts", "ownedBranches")).toBe(
    "application-contract"
  );
  expect(status("lib/db/owned-branches.ts", "withOwnedBranch")).toBe(
    "application-contract"
  );
  expect(status("lib/db/eve-title.ts", "replaceEveRootFallbackTitle")).toBe(
    "needs-review"
  );
  expect(status("chatjs/generated/installed.ts", "installedPlugins")).toBe(
    "needs-review"
  );
  expect(
    status("chatjs/generated/installed-turn-models.ts", "TurnModelPicker")
  ).toBe("needs-review");
  expect(status("lib/db/eve-title.ts", "settleEveRootFallbackTitle")).toBe(
    "needs-review"
  );
  expect(status("lib/db/owned-branches.ts", "*")).toBe("needs-review");
  for (const name of [
    "eveChat",
    "eveConversation",
    "eveFileReference",
    "user",
  ]) {
    expect(status("lib/db/schema.ts", name)).toBe("needs-review");
  }
  for (const name of ["ownedChats", "ownedChatBranches"]) {
    expect(status("lib/db/owned-chats.ts", name)).toBe("application-contract");
  }
  for (const name of ["withConversationWrite", "retiredBranches"]) {
    expect(status("lib/db/owned-branches.ts", name)).toBe(
      "application-contract"
    );
  }
  expect(status("lib/file-storage.ts", "isFileStorageConfigured")).toBe(
    "application-contract"
  );
  expect(status("lib/file-storage.ts", "uploadFileAtKey")).toBe("needs-review");
  expect(
    browserViolations(
      ["ui"],
      new Map([
        ["ui", [feature.path]],
        [feature.path, ["lib/db/owned-branches.ts"]],
      ])
    )
  ).toHaveLength(1);
});

test("Board exposes bound thread access while keeping model construction and raw data private", () => {
  const [route] = inventoryFiles(
    [],
    [{ owner: "example", source: "src", target: "app/api/example/route.ts" }]
  );
  const [generation] = inventoryFiles(
    [],
    [
      {
        owner: "board-generation",
        source: "src",
        target: "chatjs/shared/board/generation-queries.ts",
      },
    ]
  );
  const [model] = inventoryFiles(["lib/eve/resolve-model.ts"], []);
  const [db] = inventoryFiles(["lib/db/client.ts"], []);
  for (const [file, name] of [
    ["access", "authorizeBoard"],
    ["thread", "readBoardThread"],
    ["body", "readBoardJson"],
  ] as const) {
    const [api] = inventoryFiles([`lib/workspace/${file}.ts`], []);
    expect(crossingStatus(route, api, false, [], name)).toBe(
      "application-contract"
    );
    expect(crossingStatus(route, api, false, [], "workspaceRole")).toBe(
      "needs-review"
    );
    expect(
      browserViolations(["client"], new Map([["client", [api.path]]]))
    ).toHaveLength(1);
  }
  expect(crossingStatus(route, db, false, [], "getDb")).toBe("needs-review");
  expect(
    crossingStatus(route, model, false, [], "resolveConfiguredModel")
  ).toBe("needs-review");
  expect(
    crossingStatus(generation, model, false, [], "resolveConfiguredModel")
  ).toBe("server-integration");
  expect(
    crossingStatus(
      { ...generation, owners: ["example"] },
      model,
      false,
      [],
      "resolveConfiguredModel"
    )
  ).toBe("needs-review");
});

test("type-only dependencies do not put server settings in the browser", () => {
  const client = importBindings(
    '// header\n"use client"; import type { Config } from "./agent"; import { render } from "./view";',
    "app.tsx"
  );
  expect(client.directive).toBe("use client");
  expect([...client.runtime]).toEqual(["./view"]);
  const graph = new Map([
    ["page", ["./view"]],
    ["./view", ["page", "lib/agent-config.ts"]],
  ]);
  expect(browserViolations(["page"], graph)).toEqual([
    "Server dependency reached from client: page -> ./view -> lib/agent-config.ts",
  ]);
});

test("generated registration only accepts the conventional entry export", () => {
  const [registration] = inventoryFiles(
    ["chatjs/generated/installed-app-ui.ts"],
    []
  );
  const [entry] = inventoryFiles(
    [],
    [
      {
        owner: "search",
        source: "src",
        target: "chatjs/plugins/search/tool-results.ts",
      },
    ]
  );
  const [slots] = inventoryFiles(
    [],
    [
      {
        owner: "search",
        source: "src",
        target: "chatjs/plugins/search/chat.slots.tsx",
      },
    ]
  );
  expect(crossingStatus(registration, slots, true, [], "SidebarActions")).toBe(
    "framework-convention"
  );
  for (const name of ["*", "default", "helper"]) {
    expect(crossingStatus(registration, slots, true, [], name)).toBe(
      "needs-review"
    );
  }
  expect(crossingStatus(registration, entry, true, [], "default")).toBe(
    "framework-convention"
  );
  expect(crossingStatus(registration, entry, true, [], "helper")).toBe(
    "needs-review"
  );
});

test("only tools can use the metered execution API directly", () => {
  const [tool] = inventoryFiles(
    [],
    [{ owner: "custom", source: "src", target: "chatjs/tools/custom/tool.ts" }]
  );
  const [usage] = inventoryFiles(["lib/eve/tool-usage.ts"], []);
  expect(crossingStatus(tool, usage, false, [], "executeWithToolUsage")).toBe(
    "application-contract"
  );
  expect(crossingStatus(tool, usage, false, [], "createToolUsage")).toBe(
    "needs-review"
  );
  expect(
    crossingStatus(
      { ...tool, path: "chatjs/plugins/custom/tool.ts" },
      usage,
      false,
      [],
      "executeWithToolUsage"
    )
  ).toBe("needs-review");
});

test("tools can read image inputs without receiving mutable state or raw storage writes", () => {
  const [tool] = inventoryFiles(
    [],
    [{ owner: "custom", source: "src", target: "chatjs/tools/custom/tool.ts" }]
  );
  const [state] = inventoryFiles(["lib/eve/tool-image-context.ts"], []);
  const [storage] = inventoryFiles(["lib/file-storage.ts"], []);
  const [adapter] = inventoryFiles(
    [],
    [
      {
        owner: "generated-files",
        source: "src",
        target: "chatjs/shared/chat/generated-files.ts",
      },
    ]
  );
  const [scope] = inventoryFiles(["lib/eve/conversation-scope.ts"], []);
  expect(
    crossingStatus(tool, scope, false, [], "resolveEveConversationScope")
  ).toBe("needs-review");
  expect(
    crossingStatus(adapter, scope, false, [], "resolveEveConversationScope")
  ).toBe("server-integration");
  expect(crossingStatus(tool, state, false, [], "readToolImages")).toBe(
    "application-contract"
  );
  expect(crossingStatus(tool, state, false, [], "eveToolImageContext")).toBe(
    "needs-review"
  );
  expect(
    crossingStatus(
      { ...tool, path: "chatjs/plugins/custom/tool.ts" },
      state,
      false,
      [],
      "readToolImages"
    )
  ).toBe("needs-review");
  const [channel] = inventoryFiles(["lib/eve/channel-files.ts"], []);
  expect(crossingStatus(adapter, channel, false, [], "requestToolFile")).toBe(
    "server-integration"
  );
  expect(crossingStatus(tool, channel, false, [], "requestToolFile")).toBe(
    "needs-review"
  );
  for (const name of [
    "downloadFile",
    "createFileId",
    "uploadFileAtKey",
    "getFileMetadata",
  ]) {
    expect(crossingStatus(tool, storage, false, [], name)).toBe("needs-review");
    expect(crossingStatus(adapter, storage, false, [], name)).toBe(
      "needs-review"
    );
    expect(
      crossingStatus(
        { ...adapter, owners: ["custom"] },
        storage,
        false,
        [],
        name
      )
    ).toBe("needs-review");
  }
});

test("only the transcript adapter can compose the chat message list and viewport", () => {
  const [transcript] = inventoryFiles(
    [],
    [
      {
        owner: "chat-transcript",
        source: "src",
        target: "chatjs/shared/chat/chat-transcript.tsx",
      },
    ]
  );
  for (const [file, symbol] of [
    ["components/chat/chat-message-list.tsx", "ChatMessageList"],
    ["components/chat/transcript-viewport.tsx", "TranscriptViewport"],
  ]) {
    const [component] = inventoryFiles([file], []);
    expect(crossingStatus(transcript, component, false, [], symbol)).toBe(
      "application-contract"
    );
    expect(crossingStatus(transcript, component, false, [], "other")).toBe(
      "needs-review"
    );
    expect(
      crossingStatus(
        { ...transcript, owners: ["unrelated"] },
        component,
        false,
        [],
        symbol
      )
    ).toBe("needs-review");
  }
});

test("cross-owner enumeration stays in operator scripts, including same-item imports", () => {
  const scan = "chatjs/shared/chat/conversation-maintenance.ts";
  const command = "chatjs/plugins/fixture/commands/reindex.ts";
  expect(commandViolations(command, [{ to: scan }])).toEqual([]);
  for (const directive of ["use client", "use server"]) {
    expect(commandViolations(command, [{ to: scan }], directive)).toHaveLength(
      1
    );
  }
  for (const from of [
    "chatjs/plugins/fixture/router.ts",
    "chatjs/plugins/fixture/chat.slots.tsx",
    "agent/hooks/events.ts",
    "app/api/data/route.ts",
    "chatjs/plugins/fixture/helpers.ts",
  ]) {
    expect(
      commandViolations(from, [{ to: scan }, { to: command }])
    ).toHaveLength(2);
  }
});

test("core cannot select optional plugins or know their persisted result tags", () => {
  const { pluginReferences } = importBindings(
    `
    if (params.has("search")) run();
    if (installedPlugins.has("notes") || plugin.id === "labels") run();
    switch (pluginId) { case "docs": break; }
    const kind = "chatjs.connector-result";
    const hint = "search";
  `,
    "activity.ts",
    undefined,
    new Set(["notes", "labels", "docs", "connector", "search"])
  );
  expect([...pluginReferences]).toEqual([
    "notes",
    "labels",
    "docs",
    "connector",
  ]);
});
test("empty installs keep typed contracts and exclude feature implementations", () => {
  expect(
    optionalImplementationFiles(
      [
        "components/eve/eve-notes-result.tsx",
        "chatjs/core/chat/turn-model-picker.ts",
        "chatjs/generated/installed-notes.ts",
        "lib/notes.test.ts",
        "lib/paper-notesheet.ts",
        "chatjs/plugins/other/picker.tsx",
        "lib/notes/read.ts",
      ],
      ["notes", "model-picker"]
    )
  ).toEqual([
    "components/eve/eve-notes-result.tsx",
    "chatjs/plugins/other/picker.tsx",
    "lib/notes/read.ts",
  ]);
});
