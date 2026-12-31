import type { DynamicModelContext, AgentReasoningDefinition } from "eve";
import { wrapLanguageModel } from "ai";
import { threadPolicy } from "../../../chatjs/shared/board/thread-model";
import type { SessionModel } from "@/chatjs/core/session/contracts";
import { boardModelPolicy } from "../../../lib/board/model-policy";
import { boardSession } from "./session";

export const boardModel = async (
  ctx: DynamicModelContext,
  defaults: { model: string; reasoning?: AgentReasoningDefinition },
  resolve: (id: string) => Promise<SessionModel>
) => {
  const scope = boardSession(ctx.session, ctx.channel);
  if (!scope || scope.kind === "team") {
    return null;
  }
  if (scope.kind === "invalid") {
    throw new Error("Invalid Board session.");
  }
  const policy = await boardModelPolicy(scope, defaults.model);
  const resolved = await resolve(policy.id);
  const middleware = threadPolicy(
    ctx,
    policy.instructions,
    policy.authorize,
    policy.tools
  );
  const model = {
    ...resolved,
    model: wrapLanguageModel({ model: resolved.model, middleware }),
  };
  return scope.kind === "agent"
    ? { ...model, reasoning: defaults.reasoning }
    : model;
};
