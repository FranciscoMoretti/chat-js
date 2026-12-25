import { expect, test } from "bun:test";
import {
  defineOpenAICompatibleGateway,
  defineGatewayItem,
  definePluginItem,
  defineToolItem,
  defineSandboxItem,
} from "../../../registry/authoring";
import { compileItem } from "../../../registry/scripts/compile";
import { installationCatalogItem } from "../../../registry/installation-catalog";

const base = { id: "example", title: "Example" };

test("gateway defaults, environment and custom entry match installer metadata", () => {
  const compatible = defineOpenAICompatibleGateway({
    ...base,
    baseURL: "https://example.org/v1/",
    apiKeyEnv: "EXAMPLE_API_KEY",
    defaultModel: "text",
  });
  const item = compileItem(compatible, new Map());
  const { definition } = installationCatalogItem(item);
  expect(definition).toMatchObject({
    kind: "gateway",
    envRequirements: [{ options: [["EXAMPLE_API_KEY"]] }],
    defaults: { roles: { smart: "text" }, workflows: { chat: "text" } },
  });
  if (definition?.kind !== "gateway") {
    throw new Error("Expected gateway");
  }
  const manual = defineGatewayItem({
    ...base,
    capabilities: definition.capabilities,
    defaults: definition.defaults,
    envRequirements: [],
  });
  expect(() =>
    compileItem(manual, new Map([["gateway.ts", "export class Private {}"]]))
  ).toThrow("expected export Gateway");
  expect(() =>
    compileItem(
      { ...compatible, baseURL: "https://example.org?token=bad" },
      new Map()
    )
  ).toThrow("credentials");
  expect(() =>
    compileItem({ ...compatible, baseURL: "http://example.org/v1" }, new Map())
  ).toThrow("HTTPS");
  expect(() =>
    compileItem(
      { ...compatible, baseURL: "http://localhost:8000/v1" },
      new Map()
    )
  ).not.toThrow();
  expect(() =>
    compileItem({ ...compatible, apiKeyEnv: "not-a-variable" }, new Map())
  ).toThrow();
  expect(() =>
    compileItem(
      compatible,
      new Map([["gateway/models.ts", "export const wrong = 1;"]])
    )
  ).toThrow("mapModel");
});

test("a tool gets one descriptor, including its optional renderer and composer", () => {
  const tool = defineToolItem({
    ...base,
    id: "generate-svg",
    composer: {
      name: "Generate SVGs",
      shortName: "SVG",
      icon: "ImagePlus",
      placement: "menu",
    },
    envRequirements: [{ options: [["QUIVERAI_API_KEY"]] }],
  });
  const files = new Map([
    ["tool.ts", "export const generateSvgTool = {};"],
    ["renderer.tsx", "export const GenerateSvgRenderer = () => null;"],
  ]);
  const item = compileItem(tool, files);
  const descriptor = item.files?.find(
    (file) => file.target === "~/chatjs/tools/generate-svg/chatjs.json"
  );
  expect(JSON.parse(descriptor?.content ?? "null")).toEqual(item.meta?.chatjs);
  expect(item.meta?.chatjs).toMatchObject({
    tools: [
      {
        toolExport: "generateSvgTool",
        rendererExport: "GenerateSvgRenderer",
        composer: tool.composer,
      },
    ],
  });
  files.set("renderer.tsx", "export const Wrong = () => null;");
  expect(() => compileItem(tool, files)).toThrow("GenerateSvgRenderer");
  files.delete("renderer.tsx");
  files.set(
    "tool.ts",
    'import "missing-package"; export const generateSvgTool = {};'
  );
  expect(() => compileItem(tool, files)).toThrow(
    "undeclared dependency missing-package"
  );
});

test("a workflow needs its native default export and its typed registration", () => {
  const tool = defineToolItem({
    ...base,
    tools: [{ toolExport: "runReport", workflow: true }],
  });
  const files = new Map([
    [
      "tool.ts",
      'export { default as runReport } from "@/agent/tools/runReport";',
    ],
  ]);
  const entry = "agent/tools/runReport.ts";
  expect(() => compileItem(tool, files)).toThrow(entry);
  files.set(entry, "export const runReport = {};");
  expect(() => compileItem(tool, files)).toThrow("expected export default");
  files.set(entry, "export default {};");
  expect(() => compileItem(tool, files)).not.toThrow();
});

test("validate plugin entries and detect reserved descriptor targets", () => {
  const plugin = definePluginItem({ ...base, requiresApp: "chat" });
  const files = new Map([["tool-results.ts", "export const wrong = {};"]]);
  expect(() => compileItem(plugin, files)).toThrow("export default");
  files.set("tool-results.ts", "export default {};");
  const item = compileItem(plugin, files);
  expect(item.meta?.chatjs).toMatchObject({
    files: ["chatjs/plugins/example/tool-results.ts"],
    contractVersion: 4,
  });
  files.set("plugin.json", "{}");
  expect(() => compileItem(plugin, files)).toThrow(
    "Duplicate installation target"
  );
});

test("setup validators are checked without executing plugin code", () => {
  const plugin = definePluginItem(base);
  const files = new Map([
    ["validate-env.ts", "export const validate = () => [];"],
  ]);
  expect(() => compileItem(plugin, files)).toThrow("export default");
  files.set(
    "validate-env.ts",
    'throw new Error("unexpected execution"); export default () => [];'
  );
  expect(() => compileItem(plugin, files)).not.toThrow();
});

test("Markdown claims require the Markdown entry and starter support without executing publisher code", () => {
  const plugin = definePluginItem({
    ...base,
    streamdown: ["math"],
    requiresCapabilities: ["markdown"],
  });
  const source = 'throw new Error("unexpected execution"); export default {};';
  const files = new Map([["markdown.ts", source]]);
  expect(() => compileItem(definePluginItem(base), files)).toThrow(
    "streamdown keys"
  );
  expect(compileItem(plugin, files).meta?.chatjs).toMatchObject({
    streamdown: ["math"],
  });
  expect(() => compileItem(plugin, new Map([["helper.ts", source]]))).toThrow(
    "markdown.ts"
  );
  expect(() =>
    compileItem({ ...plugin, requiresCapabilities: ["sidebar"] }, files)
  ).toThrow("markdown capability");
});

test("Board preview hints reach Create without changing the installed descriptor", () => {
  const plugin = definePluginItem({
    ...base,
    itemName: "example-board",
    requiresApp: "board",
    boardPreview: "agent-reply",
  });
  const item = compileItem(
    plugin,
    new Map([
      ["board.slots.tsx", "export const AgentReplyActions = () => null;"],
    ])
  );
  expect(item.name).toBe("example-board");
  expect(item.meta?.boardPreview).toBe("agent-reply");
  expect(installationCatalogItem(item)).not.toHaveProperty("boardPreview");
  expect(item.meta?.chatjs).not.toHaveProperty("boardPreview");
});

test("plugin adapters reach Next and EVE discovery paths and remain owned", () => {
  const plugin = definePluginItem(base);
  const sources = new Map([
    ["hook.ts", "export default {};"],
    [
      "adapters/agent/hooks/example.ts",
      'export { default } from "@/chatjs/plugins/example/hook";',
    ],
    [
      "adapters/app/api/example/route.ts",
      "export const GET = () => Response.json({});",
    ],
  ]);
  const item = compileItem(plugin, sources);
  expect(item.meta?.chatjs).toMatchObject({
    files: [
      "agent/hooks/example.ts",
      "app/api/example/route.ts",
      "chatjs/plugins/example/hook.ts",
    ],
  });
  sources.set("adapters/lib/config.ts", "export default {};");
  expect(() => compileItem(plugin, sources)).toThrow("Invalid plugin adapter");
});

test("native sandbox keeps its source and cannot overwrite another agent entry", () => {
  const sandbox = defineSandboxItem({ ...base, runtimes: ["python"] });
  const files = new Map([
    [
      "sandbox.ts",
      "export const environment = {}; export default environment;",
    ],
  ]);
  const item = compileItem(sandbox, files);
  expect(item.files?.[0]).toMatchObject({
    target: "~/agent/sandbox.ts",
    content: files.get("sandbox.ts"),
  });
  files.set("agent.ts", "export default {};");
  expect(() => compileItem(sandbox, files)).toThrow("supporting files");
});

test("capability-only plugins cannot claim conversation entries or revive obsolete files", () => {
  const plugin = definePluginItem({
    ...base,
    requiresCapabilities: ["file-viewer-actions"],
  });
  expect(() =>
    compileItem(
      plugin,
      new Map([["auth/session-profile.ts", "export default {};"]])
    )
  ).toThrow("requires sessionAuthenticator");
  for (const file of [
    "router.ts",
    "conversation/submit.ts",
    "conversation/create.ts",
  ]) {
    expect(() =>
      compileItem(plugin, new Map([[file, "export const wrong = 1;"]]))
    ).toThrow(`example: ${file} is reserved`);
  }
  expect(() =>
    compileItem(plugin, new Map([["chat-ui.ts", "export const chatUi = {};"]]))
  ).toThrow("replace chat-ui.ts");
  expect(() =>
    compileItem(
      plugin,
      new Map([["lib/router.ts", "export const helper = 1;"]])
    )
  ).not.toThrow();
});

test("slot modules register explicit value exports without running publisher code", () => {
  const plugin = definePluginItem({ ...base, requiresApp: "chat" });
  const compile = (source: string, explicit = false) => {
    const files = new Map([["orders.slots.tsx", source]]);
    if (explicit) {
      files.set("app-ui.ts", "export default {};");
    }
    return compileItem(plugin, files);
  };
  const view =
    'throw new Error("do not execute"); export type Order = string; export function OrderActions() { return null; }';
  expect(() => compile(view)).not.toThrow();
  expect(() => compile(view, true)).toThrow("replace app-ui.ts");
  for (const invalid of [
    "export default function OrderActions() {}",
    "export * from './orders';",
    "export const helper = 1;",
    "export type OrderActions = string;",
    "export function OrderActions() {} export { OrderActions };",
  ]) {
    expect(() => compile(invalid)).toThrow(
      "explicitly export named slot components"
    );
  }
});

test("the exact tables entry and additional schema paths are registered once", () => {
  const tables = "chatjs/plugins/example/database/tables.ts";
  const extra = "chatjs/plugins/example/database/archive.ts";
  const plugin = definePluginItem({
    ...base,
    databaseSchemas: [extra, tables],
  });
  const source =
    "throw new Error('do not evaluate'); export const record = {};";
  const files = new Map([
    ["database/tables.ts", source],
    ["database/archive.ts", source],
    ["nested/database/tables.ts", source],
  ]);
  expect(compileItem(plugin, files).meta?.chatjs).toMatchObject({
    databaseSchemas: [tables, extra],
  });
  files.delete("database/tables.ts");
  expect(() => compileItem(plugin, files)).toThrow(
    "must be a file in the selected plugin"
  );
  expect(
    compileItem(definePluginItem(base), files).meta?.chatjs
  ).not.toHaveProperty("databaseSchemas");
});
