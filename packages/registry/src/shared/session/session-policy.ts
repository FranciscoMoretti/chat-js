import type { AgentDefinition } from "eve";
import { defineDynamic } from "eve/models";
import type { ApprovalPolicy } from "eve/tools/approval";

interface SessionPolicy {
  model: Parameters<typeof defineDynamic>[0];
  allowTool: (
    context: Parameters<ApprovalPolicy>[0]
  ) => boolean | Promise<boolean>;
}

// A channel can restrict an agent's tools. Passing that check still leaves
// the decision with the agent and EVE's normal approval rules.
export const bindSessionPolicy = (
  options: Omit<
    AgentDefinition,
    "model" | "modelOptions" | "modelContextWindowTokens"
  > & { model?: AgentDefinition["model"] },
  policy: SessionPolicy
) => {
  const approval: ApprovalPolicy = async (context) => {
    if (!(await policy.allowTool(context))) {
      return "denied";
    }
    return await options.approval?.(context);
  };
  return { ...options, model: defineDynamic(policy.model), approval };
};
