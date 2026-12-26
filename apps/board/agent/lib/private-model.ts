import { isDemoDeployment } from "../../lib/workspace/demo";
import { reserveDemoUsage } from "../../lib/workspace/rate-limit";
import type { LanguageModelMiddleware } from "ai";
import { wrapLanguageModel } from "ai";
import { getDb } from "../../lib/db/client";
import type { Destination } from "../../lib/workspace/destination";
import { currentDestination } from "../../lib/workspace/destination";
import {
  resolveConfiguredModel,
  loadEveModelDefinition,
} from "../../lib/eve/resolve-model";

const outputLimit = 1024;
const inputLimit = 64_000;

export const workspaceModel = async (
  destination: Destination,
  modelId: string
) => {
  await currentDestination(destination);
  const demo = isDemoDeployment();
  const id = demo
    ? (process.env.BOARD_DEMO_MODEL?.trim() ?? "") || "openai/gpt-5-nano"
    : modelId;
  const resolved = await resolveConfiguredModel(id, {
    fallback: 16_384,
    override: process.env.AGENT_MODEL_CONTEXT_WINDOW_TOKENS,
  });
  const middleware: LanguageModelMiddleware = {
    specificationVersion: "v4",
    transformParams: async ({ params }) => {
      await currentDestination(destination);
      const bytes = Buffer.byteLength(JSON.stringify(params.prompt));
      if (bytes > inputLimit) {
        throw new Error("Board thread is too long.");
      }
      if (demo) {
        const { pricing } = await loadEveModelDefinition(id, []);
        const input = Math.max(
          Number(pricing.input),
          Number(pricing.input_cache_write ?? 0)
        );
        const output = Number(pricing.output);
        // Conservative byte upper bound plus protocol overhead. Unpriced models fail closed.
        if (!(input > 0 && output > 0)) {
          throw new Error("Demo model requires published token prices.");
        }
        await reserveDemoUsage(
          getDb().$client,
          destination.userId,
          Math.ceil(100 * ((bytes + 4096) * input + outputLimit * output)),
          Number(process.env.BOARD_DEMO_DAILY_CENTS ?? 1000)
        );
      }
      return {
        ...params,
        tools: [],
        toolChoice: { type: "none" },
        maxOutputTokens: outputLimit,
      };
    },
    wrapGenerate: async ({ doGenerate }) => {
      const result = await doGenerate();
      if (result.content.some((part) => part.type === "tool-call")) {
        throw new Error("Board tools unavailable.");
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
                part.type === "tool-call" ||
                part.type.startsWith("tool-input-")
              ) {
                throw new Error("Board tools unavailable.");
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
