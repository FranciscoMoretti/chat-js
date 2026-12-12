import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";

import path from "node:path";
import { tmpdir } from "node:os";

import { builtInGateways } from "../../../registry/src/gateways/catalog";

import { gatewayConfigEdit, readProviderId } from "./provider-config";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map(async (root) => {
      await rm(root, { force: true, recursive: true });
    })
  );
});
test("provider replacement recognizes literal wrappers and refuses unknown installed IDs", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-provider-"));
  roots.push(root);
  await mkdir(path.join(root, "chatjs/providers"), { recursive: true });
  const file = path.join(root, "chatjs/providers/gateway-defaults.ts");
  await writeFile(
    file,
    'export const gatewayType = ("openai" as const) satisfies string;'
  );
  expect(await readProviderId(root, "gateway")).toBe("openai");
  await writeFile(file, "export const gatewayType = `openai`;");
  expect(await readProviderId(root, "gateway")).toBe("openai");
  await writeFile(file, "export const gatewayType = process.env.GATEWAY;");
  expect(readProviderId(root, "gateway")).rejects.toThrow("Cannot determine");
});
test("gateway replacement edits only the active root config discriminator", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-provider-config-"));
  roots.push(root);
  const original =
    'const unrelated = { ai: { gateway: "other" } };\nconst config = defineConfig({ ai: { gateway: "openai", models: { chat: "chosen" } }, extra: { ai: { gateway: "nested" } } });\nexport default config;\n';
  await writeFile(path.join(root, "agent.config.ts"), original);
  const item = builtInGateways.find(
    (gateway: {
      readonly meta: { readonly chatjs: { readonly id: string } };
    }) => gateway.meta.chatjs.id === "vercel"
  );
  if (!item) {
    throw new Error("Missing Vercel fixture");
  }
  const selection = { definition: item.meta.chatjs, source: "vercel" };
  expect(await gatewayConfigEdit(root, selection)).toBe(
    original.replace('gateway: "openai"', 'gateway: "vercel"')
  );
  expect(await readFile(path.join(root, "agent.config.ts"), "utf-8")).toBe(
    original
  );
  const bound = original
    .replace("const config = defineConfig({", "const configInput = {")
    .replace(
      "} });\nexport default config;",
      "} };\nexport default defineConfig(configInput);"
    );
  await writeFile(path.join(root, "agent.config.ts"), bound);
  expect(await gatewayConfigEdit(root, selection)).toBe(
    bound.replace('gateway: "openai"', 'gateway: "vercel"')
  );
  const awaitUsing = bound.replace(
    "const configInput",
    "await using configInput"
  );
  await writeFile(path.join(root, "agent.config.ts"), awaitUsing);
  expect(await gatewayConfigEdit(root, selection)).toBe(
    awaitUsing.replace('gateway: "openai"', 'gateway: "vercel"')
  );
  await writeFile(
    path.join(root, "agent.config.ts"),
    bound.replace("defineConfig(", "transformConfig(")
  );
  expect(gatewayConfigEdit(root, selection)).rejects.toThrow(
    "literal ai.gateway"
  );
  const mutable = bound
    .replace("const configInput", "let configInput")
    .replace(
      "export default",
      'configInput = { ai: { gateway: "vercel" } };\nexport default'
    );
  await writeFile(path.join(root, "agent.config.ts"), mutable);
  expect(gatewayConfigEdit(root, selection)).rejects.toThrow(
    "literal ai.gateway"
  );
  expect(await readFile(path.join(root, "agent.config.ts"), "utf-8")).toBe(
    mutable
  );
  const modified = bound.replace(
    "export default",
    'configInput.ai = { gateway: "openai", models: { chat: "other" } };\nexport default'
  );
  await writeFile(path.join(root, "agent.config.ts"), modified);
  expect(gatewayConfigEdit(root, selection)).rejects.toThrow(
    "literal ai.gateway"
  );
});

test.each([
  ["/* leading comment */ const /* binding comment */", true],
  ["let", false],
  ["var", false],
])(
  "gateway replacement follows only immutable %s bindings with one use",
  async (declaration, safe) => {
    const root = await mkdtemp(path.join(tmpdir(), "chatjs-provider-binding-"));
    roots.push(root);
    const source = `${declaration} config = { ai: { gateway: "openai" } };\nexport default defineConfig(config);\n`;
    await writeFile(path.join(root, "agent.config.ts"), source);
    const item = builtInGateways.find(
      (gateway: {
        readonly meta: { readonly chatjs: { readonly id: string } };
      }) => gateway.meta.chatjs.id === "vercel"
    );
    if (!item) {
      throw new Error("Missing Vercel fixture");
    }
    const selection = { definition: item.meta.chatjs, source: "vercel" };
    if (safe) {
      expect(await gatewayConfigEdit(root, selection)).toBe(
        source.replace('gateway: "openai"', 'gateway: "vercel"')
      );
    } else {
      expect(gatewayConfigEdit(root, selection)).rejects.toThrow(
        "literal ai.gateway"
      );
    }
  }
);

test.each([
  ['{ ai: { gateway: "openai", ...loadAiSettings() } }', false],
  ['{ ai: { gateway: "openai" }, ...loadConfig() }', false],
  ['{ ai: { gateway: "openai", [settingKey]: "other" } }', false],
  ['{ ai: { gateway: "openai" }, [sectionKey]: {} }', false],
  ['{ ai: { gateway: "openai", get gateway() { return "other"; } } }', false],
  ['{ ...loadConfig(), ai: { ...loadAiSettings(), gateway: "openai" } }', true],
  ['{ ai: { gateway: "inactive" }, ai: { gateway: "openai" } }', true],
  ['{ ai: { gateway: "inactive", gateway: "openai" } }', true],
])(
  "gateway replacement respects property order in %s",
  async (config, safe) => {
    const root = await mkdtemp(path.join(tmpdir(), "chatjs-provider-spreads-"));
    roots.push(root);
    const file = path.join(root, "agent.config.ts");
    const item = builtInGateways.find(
      (gateway: {
        readonly meta: { readonly chatjs: { readonly id: string } };
      }) => gateway.meta.chatjs.id === "vercel"
    );
    if (!item) {
      throw new Error("Missing Vercel fixture");
    }
    const selection = { definition: item.meta.chatjs, source: "vercel" };
    const original = `export default defineConfig(${config});\n`;
    await writeFile(file, original);
    if (safe) {
      expect(await gatewayConfigEdit(root, selection)).toBe(
        original.replace('gateway: "openai"', 'gateway: "vercel"')
      );
    } else {
      expect(gatewayConfigEdit(root, selection)).rejects.toThrow(
        "literal ai.gateway"
      );
    }
    expect(await readFile(file, "utf-8")).toBe(original);
  }
);
