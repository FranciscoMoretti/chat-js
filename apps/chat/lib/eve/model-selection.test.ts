import { MockLanguageModelV4 } from "ai/test";
import { expect, test, vi } from "vitest";

import {
  loadEveModelDefinition,
  resolveAuxiliaryModel,
  resolveEveModel,
} from "./model-selection";

vi.mock("@/agent/options", () => ({ agentOptions: { model: "plain" } }));

const { discoverModels, modelCall } = vi.hoisted(() => ({
  modelCall: vi
    .fn<(id: string) => Promise<never>>()
    .mockRejectedValue(new Error("private provider details")),
  discoverModels: vi.fn().mockResolvedValue([
    {
      context_window: 0,
      id: "plain",
      owned_by: "openai",
      pricing: {},
      tags: [],
      type: "language",
    },
    {
      context_window: 2000,
      id: "thinking",
      owned_by: "anthropic",
      pricing: {},
      tags: ["reasoning"],
      type: "language",
    },
    {
      context_window: 3000,
      id: "google-thinking",
      owned_by: "google",
      pricing: {},
      tags: ["reasoning"],
      type: "language",
    },
    {
      context_window: 4000,
      id: "xai-model",
      owned_by: "xai",
      pricing: {},
      tags: ["reasoning"],
      type: "language",
    },
    { id: "disabled", pricing: {}, tags: [], type: "language" },
    { id: "image", pricing: {}, tags: [], type: "image" },
  ]),
}));

vi.mock("../ai/active-gateway", () => ({
  getActiveGateway: () => ({
    createLanguageModel: (id: string) =>
      new MockLanguageModelV4({
        doGenerate:
          id === "xai-model"
            ? vi.fn().mockResolvedValue({
                content: [
                  { type: "text", text: "<think>hidden</think>Visible title" },
                ],
                finishReason: { unified: "stop", raw: "stop" },
                usage: {
                  inputTokens: { total: 1 },
                  outputTokens: { total: 4 },
                },
                warnings: [],
              })
            : async () => await modelCall(id),
        modelId: id,
        provider: "test",
      }),
    fetchModels: discoverModels,
  }),
}));
vi.mock("../model-policy", () => ({
  modelPolicy: {
    disabledModels: ["disabled"],
    providerOrder: [],
    gateway: "test",
  },
}));

test("keeps the provider model and reasoning variant distinct", async () => {
  expect(await loadEveModelDefinition()).toMatchObject({
    id: "plain",
    reasoning: false,
  });
  expect(await loadEveModelDefinition("thinking")).toMatchObject({
    reasoning: false,
  });
  expect(await loadEveModelDefinition("thinking-reasoning")).toMatchObject({
    apiModelId: "thinking",
    reasoning: true,
  });
  expect(await resolveEveModel("thinking-reasoning")).toMatchObject({
    model: { modelId: "thinking-reasoning" },
    modelContextWindowTokens: 2000,
    modelOptions: {
      providerOptions: { anthropic: { thinking: { type: "enabled" } } },
    },
  });
});
const providerOptionCases: readonly Readonly<{
  expected: Readonly<Record<string, unknown>>;
  modelId: string;
}>[] = [
  { expected: { openai: {} }, modelId: "plain" },
  {
    expected: {
      anthropic: { thinking: { budgetTokens: 4096, type: "enabled" } },
    },
    modelId: "thinking-reasoning",
  },
  {
    expected: { google: { thinkingConfig: { thinkingBudget: 10_000 } } },
    modelId: "google-thinking-reasoning",
  },
  { expected: { xai: {} }, modelId: "xai-model" },
];
test.each(providerOptionCases)(
  "validates native provider options for $modelId",
  async ({ expected, modelId }) => {
    const resolved = await resolveEveModel(modelId);
    expect(resolved.modelOptions.providerOptions).toEqual(expected);
  }
);

test("only auxiliary xAI reasoning selections remove thinking tags from generated text", async () => {
  const reasoning = await resolveAuxiliaryModel("xai-model-reasoning");
  expect(reasoning.modelId).toBe("xai-model");
  const extracted = await reasoning.doGenerate({ prompt: [] });
  expect(extracted.content).toMatchObject([
    { type: "reasoning", text: "hidden" },
    { type: "text", text: "Visible title" },
  ]);
  const plain = await resolveAuxiliaryModel("xai-model");
  const unmodified = await plain.doGenerate({ prompt: [] });
  expect(unmodified.content).toEqual([
    { type: "text", text: "<think>hidden</think>Visible title" },
  ]);
  await expect(resolveAuxiliaryModel("disabled")).rejects.toThrow(
    "not available"
  );
});

test("the logical reasoning identity still dispatches to the original provider model", async () => {
  const resolved = await resolveEveModel("thinking-reasoning");
  await expect(resolved.model.doGenerate({ prompt: [] })).rejects.toThrow(
    "Model provider request failed"
  );
  expect(modelCall).toHaveBeenLastCalledWith("thinking");
});
test.each(["unknown", "disabled", "image", "plain-reasoning"])(
  "rejects unavailable selection %s",
  async (id) => {
    await expect(loadEveModelDefinition(id)).rejects.toThrow("not available");
  }
);

test("chooses a discovered chat model when the gateway's preferred ID is missing", async () => {
  const { loadDefaultEveWebModelId } = await import("./model-selection");
  expect(await loadDefaultEveWebModelId("missing-default")).toBe("plain");
});

test("retries discovery after a gateway error and reuses the successful catalog", async () => {
  vi.resetModules();
  const { loadEveModelDefinition: load } = await import("./model-selection");
  discoverModels
    .mockClear()
    .mockRejectedValueOnce(new Error("gateway unavailable"));
  await expect(load("plain")).rejects.toThrow("gateway unavailable");
  expect(await load("plain")).toMatchObject({ id: "plain" });
  await load("thinking");
  expect(discoverModels).toHaveBeenCalledTimes(2);
});

test("the worker accepts a model with an unknown context window", async () => {
  const resolved = await resolveEveModel("plain");
  expect(resolved.modelContextWindowTokens).toBeUndefined();
});

test("hosted worker model resolution respects disabled models and context overrides", async () => {
  const { resolveConfiguredModel } = await import("./resolve-model");
  const fallback = 16_384;
  await expect(
    resolveConfiguredModel("plain", { fallback })
  ).resolves.toMatchObject({ modelContextWindowTokens: fallback });
  await expect(
    resolveConfiguredModel("thinking", { fallback })
  ).resolves.toMatchObject({ modelContextWindowTokens: 2000 });
  await expect(
    resolveConfiguredModel("thinking", { fallback, override: "4096" })
  ).resolves.toMatchObject({ modelContextWindowTokens: 4096 });
  await expect(
    resolveConfiguredModel("plain", { fallback, override: "0" })
  ).rejects.toThrow("positive integer");
  await expect(
    resolveConfiguredModel("disabled", { fallback })
  ).rejects.toThrow("not available");
});

test("a gateway without context metadata can use the worker's configured context window", async () => {
  vi.stubEnv("AGENT_MODEL_CONTEXT_WINDOW_TOKENS", "16384");
  try {
    const model = await resolveEveModel("plain");
    expect(model.modelContextWindowTokens).toBe(16_384);
  } finally {
    vi.unstubAllEnvs();
  }
});
