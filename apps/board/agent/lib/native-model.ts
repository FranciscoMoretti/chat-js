import { wrapLanguageModel } from "ai";
import type { LanguageModelMiddleware } from "ai";
import { agentConfig } from "../../lib/agent-config";
import {
  loadEveModelDefinition,
  resolveConfiguredModel,
} from "../../lib/eve/resolve-model";
import { activeAgentProfile } from "../../lib/workspace/agent-profiles";

const settlement = /^(?:board__)?(?:complete_task|block_task|fail_task)$/u;

export const nativeModel = async (profile: string, defaultModel: string) => {
  const current = await activeAgentProfile(profile);
  if (!current) {
    throw new Error("Board agent is unavailable.");
  }
  const modelId = current.model ?? defaultModel;
  const definition = await loadEveModelDefinition(
    modelId,
    agentConfig.disabledModels
  );
  if (definition.toolCall === false) {
    throw new Error("Board agent model does not support task tools.");
  }
  const resolved = await resolveConfiguredModel(modelId, {
    fallback: 16_384,
    override: process.env.AGENT_MODEL_CONTEXT_WINDOW_TOKENS,
  });
  const middleware: LanguageModelMiddleware = {
    specificationVersion: "v4",
    transformParams: async ({ params }) => {
      if (!(await activeAgentProfile(profile))) {
        throw new Error("Board agent is unavailable.");
      }
      const tools =
        params.tools?.filter(
          (tool) => tool.type === "function" && settlement.test(tool.name)
        ) ?? [];
      return {
        ...params,
        tools,
        toolChoice: tools.length === 0 ? { type: "none" } : { type: "auto" },
      };
    },
    wrapGenerate: async ({ doGenerate }) => {
      const result = await doGenerate();
      if (
        result.content.some(
          (part) => part.type === "tool-call" && !settlement.test(part.toolName)
        )
      ) {
        throw new Error("Board tool unavailable.");
      }
      return result;
    },
    wrapStream: async ({ doStream }) => {
      const result = await doStream();
      return {
        ...result,
        stream: result.stream.pipeThrough(
          new TransformStream({
            transform(part, controller) {
              if (
                (part.type === "tool-call" ||
                  part.type === "tool-input-start") &&
                !settlement.test(part.toolName)
              ) {
                throw new Error("Board tool unavailable.");
              }
              controller.enqueue(part);
            },
          })
        ),
      };
    },
  };
  return {
    ...resolved,
    model: wrapLanguageModel({ model: resolved.model, middleware }),
  };
};
