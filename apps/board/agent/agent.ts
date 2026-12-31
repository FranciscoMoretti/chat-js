import { bindSessionPolicy } from "../lib/eve/session-policy";
import { resolveConfiguredModel } from "../lib/eve/resolve-model";
import { defineAgent } from "eve";
import { projectAgent } from "../lib/eve/project-agent";
import { agentOptions } from "../agent.config";
import { allowBoardTool } from "./lib/board/approval";
import { boardModel } from "./lib/board/model";

const { reasoning } = agentOptions;
const resolveModel = async (id: string) =>
  await resolveConfiguredModel(id, {
    override: process.env.AGENT_MODEL_CONTEXT_WINDOW_TOKENS,
    fallback: 16_384,
  });

export default defineAgent(
  projectAgent(
    bindSessionPolicy(agentOptions, {
      allowTool: allowBoardTool,
      model: async (ctx) => {
        const model =
          (process.env.AGENT_MODEL?.trim() ?? "") || agentOptions.model;
        const override = await boardModel(
          ctx,
          { model, reasoning },
          resolveModel
        );
        return (
          override ?? {
            ...(await resolveModel(model)),
            reasoning,
          }
        );
      },
    }),
    { unattended: true }
  )
);
