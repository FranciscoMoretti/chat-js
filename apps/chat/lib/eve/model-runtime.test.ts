import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("loads the agent, titles, follow-ups and media providers through EVE without a Next.js runtime", () => {
  // Use EVE's production loader in plain Node: tsx and Vitest module mocks
  // otherwise hide extensionless package imports and Next cache dependencies.
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `
import assert from "node:assert/strict";
import { resolve } from "node:path";
const { loadAuthoredModuleNamespace } = await import(
  new URL("./internal/authored-module-loader.js", import.meta.resolve("eve"))
);
globalThis.fetch = async (url) => {
  assert.equal(String(url), "https://ai-gateway.vercel.sh/v1/models");
  return Response.json({object: "list", data: [{
    id: "openai/gpt-5-nano", type: "language", object: "model", name: "GPT-5 nano",
    owned_by: "openai", created: 0, context_window: 1000, max_tokens: 100,
    description: "", pricing: {},
  }]});
};
const load = (path) => loadAuthoredModuleNamespace(resolve(path), { appRoot: process.cwd() });
const providers = await load("lib/eve/model-selection.ts");
const model = await providers.resolveAuxiliaryModel("openai/gpt-5-nano");
assert.equal(model.modelId, "openai/gpt-5-nano");
const title = await load("chatjs/plugins/ai-titles/generate-title.ts");
assert.equal(typeof title.generateEveConversationTitleResult, "function");
const suggestions = await load("chatjs/plugins/followup-suggestions/generate-suggestions.ts");
assert.equal(typeof suggestions.generateEveFollowupSuggestions, "function");
const media = await load("chatjs/integrations/media/tool-models.ts");
assert.equal(media.eveToolModelProvider.createLanguageModel("test/media").modelId, "test/media");
const agent = await load("agent/agent.ts");
assert.ok(agent.default);
`,
    ],
    {
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      encoding: "utf-8",
      env: {
        ...process.env,
        AI_GATEWAY_API_KEY: "",
        AUTH_SECRET: "model-runtime-test-secret",
        DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
        EVE_GATEWAY_SECRET: "model-runtime-test-secret-at-least-32",
        NODE_ENV: "production",
        VERCEL_OIDC_TOKEN: "",
        WORKFLOW_POSTGRES_URL: "postgres://test:test@127.0.0.1:1/test",
      },
      timeout: 20_000,
    }
  );
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
}, 30_000);
