import { expect, test, vi } from "vitest";

import { loadModelCatalog } from "../ai/model-catalog";
import { createEveToolCost } from "@/chatjs/integrations/media/tool-cost";

const { fetchModels } = vi.hoisted(() => ({
  fetchModels: vi.fn().mockResolvedValue([
    { id: "priced", pricing: { input: "0.000001", output: "0.000002" } },
    { id: "priced-image", pricing: { image: "0.04" } },
  ]),
}));
vi.mock("../ai/active-gateway", () => ({
  getActiveGateway: () => ({ fetchModels }),
}));

test("uses cached catalog pricing for image and token charges", async () => {
  await loadModelCatalog();
  fetchModels.mockClear();
  const cost = createEveToolCost();
  cost.addImageCost("priced-image", 1, {}, "image");
  cost.addLLMCost("priced", { inputTokens: 100, outputTokens: 200 }, "image");
  expect(await cost.totalUsd()).toBeCloseTo(0.0405);
  expect(fetchModels).not.toHaveBeenCalled();
});
test("combines API and nested model usage without rounding each call", async () => {
  const cost = createEveToolCost();
  cost.addAPICost("api", 5);
  cost.addLLMCost("priced", { inputTokens: 100, outputTokens: 200 }, "image");
  expect(await cost.totalUsd()).toBeCloseTo(0.0505);
  expect(await cost.totalUsd()).toBeCloseTo(0.0505);
});
test("includes dedicated image pricing in the durable total", async () => {
  const cost = createEveToolCost();
  cost.addImageCost("priced-image", 2, {}, "image");
  expect(await cost.totalUsd()).toBeCloseTo(0.08);
});
test("missing pricing and missing usage remain unknown rather than free", async () => {
  const missing = createEveToolCost();
  missing.addLLMCost("missing", { inputTokens: 0, outputTokens: 1 }, "image");
  await expect(missing.totalUsd()).resolves.toBeUndefined();
  const empty = createEveToolCost();
  empty.addLLMCost("priced", {}, "image");
  await expect(empty.totalUsd()).resolves.toBeUndefined();
});

test.each([{ inputTokens: 100 }, { outputTokens: 100 }])(
  "partial usage remains unresolved: %j",
  async (
    usage: Readonly<
      | { inputTokens: number; outputTokens?: undefined }
      | { outputTokens: number; inputTokens?: undefined }
    >
  ) => {
    const cost = createEveToolCost();
    cost.addLLMCost("priced", usage, "image");
    await expect(cost.totalUsd()).resolves.toBeUndefined();
  }
);
