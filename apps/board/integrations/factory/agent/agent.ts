import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";
import { projectAgent } from "../../../lib/eve/project-agent";
import { agentOptions } from "../../../agent.config";

export default defineAgent(
  projectAgent(
    {
      ...agentOptions,
      model: defineDynamic(async () => {
        const { resolveConfiguredModel } =
          await import("../../../lib/eve/resolve-model");
        const modelId =
          (process.env.FACTORY_MODEL?.trim() ?? "") || agentOptions.model;
        const resolved = await resolveConfiguredModel(modelId, {
          override: process.env.FACTORY_MODEL_CONTEXT_WINDOW_TOKENS,
          fallback: 16_384,
        });
        return { ...resolved, reasoning: agentOptions.reasoning };
      }),
    },
    { unattended: true }
  )
);
