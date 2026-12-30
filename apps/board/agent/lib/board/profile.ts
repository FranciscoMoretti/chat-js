import { installedBoardAgentRuntime } from "../../../chatjs/generated/installed-board-agent-runtime";
import { nativeAgentsEnabled } from "../../../lib/workspace/native-agents";
import { nativeAgentGrant } from "../../../lib/workspace/native-agent-grants";
import type { BoardScope } from "./session";

type AgentScope = Extract<BoardScope, { kind: "agent" }>;

// Match the mounted EVE tool name. An independently installed complete_task
// tool must not inherit the Board extension's permissions.
export const isNativeSettlement = (name: string) =>
  /^board__(?:complete_task|block_task|fail_task)$/u.test(name);

const activeGrant = async ({ profile, agentId }: AgentScope) => {
  const grant = nativeAgentsEnabled() ? await nativeAgentGrant(profile) : null;
  return grant?.agent.id === agentId ? grant : null;
};

export const canSettle = async (scope: AgentScope, tool: string) =>
  isNativeSettlement(tool) && (await activeGrant(scope)) !== null;

export const requireAgent = async (scope: AgentScope) => {
  const grant = await activeGrant(scope);
  if (!grant || !installedBoardAgentRuntime) {
    throw new Error("Board agent is unavailable.");
  }
  return { agent: grant.agent, runtime: installedBoardAgentRuntime };
};

export const profileOptions = async (scope: AgentScope) => {
  const { agent, runtime } = await requireAgent(scope);
  const { name, instructions, model } = agent;
  return runtime.configure({ name, instructions, model });
};
