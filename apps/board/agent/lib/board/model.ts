import type { DynamicModelContext, AgentReasoningDefinition } from "eve";
import type { ResolveModel } from "./restricted-model";
import { restrictedModel } from "./restricted-model";
import { boardSession } from "./session";

export const boardModel = async (
  ctx: DynamicModelContext,
  defaults: { model: string; reasoning?: AgentReasoningDefinition },
  resolve: ResolveModel
) => {
  const scope = boardSession(ctx.session, ctx.channel);
  if (!scope || scope.kind === "team") {
    return null;
  }
  if (scope.kind === "invalid") {
    throw new Error("Invalid Board session.");
  }
  const model = await restrictedModel(scope, defaults.model, resolve);
  return scope.kind === "agent"
    ? { ...model, reasoning: defaults.reasoning }
    : model;
};
