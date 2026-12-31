import { installedBoardAgentRuntime } from "../../chatjs/generated/installed-board-agent-runtime";
import {
  nativeAgentsEnabled,
  nativeAgentBoardUrl,
  nativeAgentWakePath,
} from "../workspace/native-agents";
import { nativeAgentGrant } from "../workspace/native-agent-grants";
import { parseDirectAgentProfile, directPrefix } from "../workspace/direct";
import { nativeAuthorActive } from "../workspace/agent-profiles";
import type { AgentScope } from "./agent-identity";
import { AGENT_CAN } from "./agent-profile";
import { resolveBoardMatch } from "../workspace/native-agent-routing";

// Match the mounted EVE tool name. An independently installed complete_task
// tool must not inherit the Board extension's permissions.
export const isNativeSettlement = (name: string) =>
  /^board__(?:complete_task|block_task|fail_task)$/u.test(name);

const activeGrant = async ({ profile, agentId, author }: AgentScope) => {
  if (!(await nativeAuthorActive(author))) {
    return null;
  }
  const grant = nativeAgentsEnabled() ? await nativeAgentGrant(profile) : null;
  return grant?.agent.id === agentId ? grant : null;
};

export const canSettle = async (scope: AgentScope, tool: string) =>
  !parseDirectAgentProfile(scope.profile) &&
  isNativeSettlement(tool) &&
  (await activeGrant(scope)) !== null;

const requireAgent = async (scope: AgentScope) => {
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

export const assertAgentAccess = async (scope: AgentScope) => {
  await requireAgent(scope);
};

export const boardAgentAccess = (caller: () => AgentScope | null) => ({
  url: nativeAgentBoardUrl(),
  route: nativeAgentWakePath,
  can: { ...AGENT_CAN, [directPrefix]: ["read", "post", "react"] as const },
  multiTenant: {
    resolve: resolveBoardMatch,
    session: async ({ profile }: { profile: string }) => {
      const grant = nativeAgentsEnabled()
        ? await nativeAgentGrant(profile)
        : null;
      if (!grant) {
        return null;
      }
      const agentId = grant.agent.id;
      return {
        profile,
        can: { [grant.path]: grant.permissions },
        outgoing: async () => {
          const scope = caller();
          return scope?.profile === profile &&
            scope.agentId === agentId &&
            (await activeGrant(scope))
            ? undefined
            : "Agent unavailable.";
        },
      };
    },
  },
});
