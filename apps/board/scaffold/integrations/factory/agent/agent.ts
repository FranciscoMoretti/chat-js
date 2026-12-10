import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";
import { factoryAgent } from "../lib/agent-settings";

export default defineAgent({
  compaction: factoryAgent.compaction ?? undefined,
  defaultTools: factoryAgent.defaultTools,
  model: defineDynamic(async () => {
    const { resolveEveModel } = await import("../../../lib/eve/model-selection");
    const modelId = process.env.FACTORY_MODEL?.trim() || factoryAgent.model;
    const { model, modelOptions, modelContextWindowTokens } = await resolveEveModel(modelId);
    const configuredWindow = process.env.FACTORY_MODEL_CONTEXT_WINDOW_TOKENS?.trim();
    const contextWindow = configuredWindow === undefined || configuredWindow === ""
      ? (modelContextWindowTokens ?? 16_384)
      : Number(configuredWindow);
    if (!Number.isSafeInteger(contextWindow) || contextWindow < 1) {
      throw new Error("FACTORY_MODEL_CONTEXT_WINDOW_TOKENS must be a positive integer.");
    }
    return { model, modelOptions, modelContextWindowTokens: contextWindow, reasoning: factoryAgent.reasoning };
  }),
  build: {
    externalDependencies: ["pino", "pino-pretty", "thread-stream", "typescript"],
  },
  limits: {
    // Board-triggered turns have no surface for an Eve usage approval prompt.
    sessionUsage: () => false,
    ...factoryAgent.limits,
  },
});
