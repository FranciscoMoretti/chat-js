import { agentConfig } from "../../../lib/agent-config";
import { requireAgent, profileOptions, isNativeSettlement } from "./profile";
import { isDemoDeployment } from "../../../lib/workspace/demo";
import {
  reserveDemoUsage,
  reserveParticipantUsage,
} from "../../../lib/workspace/rate-limit";
import type { LanguageModelMiddleware } from "ai";
import { wrapLanguageModel } from "ai";
import { getDb } from "../../../lib/db/client";
import type { BoardScope } from "./session";
import { currentDestination } from "../../../lib/workspace/destination";
import type { SessionModel } from "@/chatjs/core/session/contracts";
import { loadEveModelDefinition } from "../../../lib/eve/resolve-model";

const outputLimit = 1024;
const inputLimit = 64_000;

export type ResolveModel = (id: string) => Promise<SessionModel>;

export const restrictedModel = async (
  scope: Exclude<BoardScope, { kind: "invalid" | "team" }>,
  modelId: string,
  resolve: ResolveModel
) => {
  const destination = scope.kind === "workspace" ? scope.destination : null;
  const settings = scope.kind === "agent" ? await profileOptions(scope) : null;
  if (destination) {
    await currentDestination(destination);
  }
  const demo = isDemoDeployment();
  const id = demo
    ? (process.env.BOARD_DEMO_MODEL?.trim() ?? "") || "openai/gpt-5-nano"
    : (settings?.model ?? modelId);
  if (settings) {
    const definition = await loadEveModelDefinition(
      id,
      agentConfig.disabledModels
    );
    if (definition.toolCall === false) {
      throw new Error("Board agent model does not support task tools.");
    }
  }
  const allowed = (name: string) =>
    settings !== null && isNativeSettlement(name);
  const resolved = await resolve(id);
  const middleware: LanguageModelMiddleware = {
    specificationVersion: "v4",
    transformParams: async ({ params }) => {
      if (scope.kind === "agent") {
        await requireAgent(scope);
        const tools =
          params.tools?.filter(
            (tool) => tool.type === "function" && allowed(tool.name)
          ) ?? [];
        return {
          ...params,
          tools,
          toolChoice: tools.length ? { type: "auto" } : { type: "none" },
        };
      }
      if (destination) {
        await currentDestination(destination);
      }
      const bytes = Buffer.byteLength(JSON.stringify(params.prompt));
      if (bytes > inputLimit) {
        throw new Error("Board thread is too long.");
      }
      if (scope.kind === "participant") {
        await reserveParticipantUsage(getDb().$client, scope.actor);
      }
      if (demo && destination) {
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
      if (
        result.content.some(
          (part) => part.type === "tool-call" && !allowed(part.toolName)
        )
      ) {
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
                ((part.type === "tool-call" ||
                  part.type === "tool-input-start") &&
                  !allowed(part.toolName)) ||
                (!settings && part.type.startsWith("tool-input-"))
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
