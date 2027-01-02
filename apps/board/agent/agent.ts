import { bindSessionPolicy } from "../lib/eve/session-policy";
import { resolveConfiguredModel } from "../lib/eve/resolve-model";
import type { AgentReasoningDefinition } from "eve";
import { defineAgent } from "eve";
import { projectAgent } from "../lib/eve/project-agent";
import { agentOptions } from "./options";
import { allowBoardTool } from "./lib/board/approval";
import { boardModel } from "./lib/board/model";

const defaults: { model: string; reasoning?: AgentReasoningDefinition } =
  agentOptions;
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
        const override = await boardModel(ctx, defaults, resolveModel);
        return (
          override ?? {
            ...(await resolveModel(defaults.model)),
            reasoning: defaults.reasoning,
          }
        );
      },
    }),
    { unattended: true }
  )
);
