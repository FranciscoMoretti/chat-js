import { resolveConfiguredModel } from "../lib/eve/resolve-model";
import { nativeProfile } from "./lib/native-profile";
import { privateDestination } from "./lib/board";
import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";
import { projectAgent } from "../lib/eve/project-agent";
import { agentOptions } from "../agent.config";

export default defineAgent(
  projectAgent(
    {
      ...agentOptions,
      model: defineDynamic(async (ctx) => {
        const modelId =
          (process.env.AGENT_MODEL?.trim() ?? "") || agentOptions.model;
        const profile = nativeProfile(ctx);
        if (profile !== null) {
          const { nativeModel } = await import("./lib/native-model");
          const model = await nativeModel(profile, modelId);
          return { ...model, reasoning: agentOptions.reasoning };
        }
        const destination = privateDestination(ctx.session);
        if (destination) {
          const { workspaceModel } = await import("./lib/private-model");
          return await workspaceModel(destination, modelId);
        }
        const resolved = await resolveConfiguredModel(modelId, {
          override: process.env.AGENT_MODEL_CONTEXT_WINDOW_TOKENS,
          fallback: 16_384,
        });
        return { ...resolved, reasoning: agentOptions.reasoning };
      }),
    },
    { unattended: true }
  )
);
