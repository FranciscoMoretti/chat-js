import { expect, test } from "bun:test";
import { installationActivation } from "./installation-activation";

test("separates declared composition, native entry points and ordinary framework source", () => {
  const result = installationActivation(
    {
      contractVersion: 4,
      requiresApp: "chat",
      id: "projects",
      kind: "plugin",
      files: [
        "chatjs/plugins/projects/router.ts",
        "chatjs/plugins/projects/conversation/lifecycle.ts",
      ],
      databaseSchemas: ["chatjs/plugins/projects/schema.ts"],
    },
    [
      "app/(chat)/project/[id]/page.tsx",
      "app/(chat)/project/helper.ts",
      "agent/hooks/projects.ts",
      "agent/subagents/researcher/tools/search.ts",
      "agent/hooks/projects.test.ts",
      "chatjs/plugins/projects/client.tsx",
    ]
  );
  expect(result.integrations).toEqual([
    "integrations/chat/server.ts",
    "integrations/database.ts",
  ]);
  expect(result.nativeEntryPoints).toEqual([
    { path: "agent/hooks/projects.ts", convention: "EVE hooks" },
    {
      path: "agent/subagents/researcher/tools/search.ts",
      convention: "EVE tools",
    },
    { path: "app/(chat)/project/[id]/page.tsx", convention: "Next.js page" },
  ]);
  expect(result.frameworkFiles).toEqual(["app/(chat)/project/helper.ts"]);
});

test("reports plugin startup wiring from its owned instrumentation entry", () => {
  const result = installationActivation(
    {
      contractVersion: 4,
      requiresApp: "chat",
      id: "startup",
      kind: "plugin",
      files: ["chatjs/plugins/startup/instrumentation.ts"],
    },
    []
  );
  expect(result.registrations).toEqual([
    "chatjs/generated/installed-instrumentation.ts",
  ]);
});
test("describes custom tool definitions without evaluating them", () => {
  const result = installationActivation(
    {
      contractVersion: 1,
      id: "diagram",
      kind: "tool",
      tools: [{ toolExport: "drawDiagram", definitionExport: "diagramTool" }],
    },
    []
  );
  expect(result.integrations).toContain("integrations/tools/definitions.ts");
});

test("reports native root configuration, markdown instructions and nested EVE tools", () => {
  const result = installationActivation({}, [
    "agent/agent.ts",
    "agent/instructions.md",
    "agent/instructions/brief.md",
    "agent/sandbox.ts",
    "agent/tools/notes/create.ts",
    "agent/lib/helper.ts",
    "agent/tools/notes/create.test.ts",
  ]);
  expect(result.nativeEntryPoints.map((item) => item.path)).toEqual([
    "agent/agent.ts",
    "agent/instructions.md",
    "agent/instructions/brief.md",
    "agent/sandbox.ts",
    "agent/tools/notes/create.ts",
  ]);
  expect(result.frameworkFiles).toEqual(["agent/lib/helper.ts"]);
});

test("plugin filenames report real generated targets and only existing customization modules", () => {
  const result = installationActivation(
    {
      id: "example",
      kind: "plugin",
      contractVersion: 4,
      requiresApp: "chat",
      files: [
        "chat.slots.tsx",
        "tool-results.ts",
        "layout.slots.tsx",
        "conversation/turn-models.ts",
        "conversation/submit.ts",
        "conversation/create.ts",
        "lib/router.ts",
      ].map((file) => `chatjs/plugins/example/${file}`),
    },
    []
  );
  expect(result.integrations).toEqual([]);
  expect(result.registrations).toEqual(
    [
      "installed-app-ui",
      "installed-creation",
      "installed-layout",
      "installed-submit-turn",
      "installed-turn-models",
    ].map((name) => `chatjs/generated/${name}.ts`)
  );
});

test("Board search only reports registrations supported by its host", () => {
  const result = installationActivation(
    {
      id: "search",
      kind: "plugin",
      contractVersion: 4,
      requiresApp: "board",
      files: [
        "chatjs/plugins/search/board-search.tsx",
        "chatjs/plugins/search/board.slots.tsx",
        "chatjs/plugins/search/helpers/conversation/lifecycle.ts",
      ],
    },
    []
  );
  expect(result.registrations).toEqual([
    "chatjs/generated/installed-app-ui.ts",
  ]);
});
