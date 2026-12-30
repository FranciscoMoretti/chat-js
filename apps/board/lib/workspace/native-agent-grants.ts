import { nativeDirectEnabled } from "./native-agents.ts";
import { channel } from "../project.ts";
import { activeAgentProfile, nativeDirectHuman } from "./agent-profiles.ts";
import { directChannel, parseDirectAgentProfile } from "./direct.ts";
import { agentProfileHandle } from "./agent-profile.ts";

export const nativeAgentGrant = async (profile: string) => {
  const direct = parseDirectAgentProfile(profile);
  if (direct) {
    if (!nativeDirectEnabled()) {
      return null;
    }
    const [agent, human] = await Promise.all([
      activeAgentProfile(profile),
      nativeDirectHuman(direct.humanKey),
    ]);
    if (!agent || human === null) {
      return null;
    }
    return {
      agent,
      path: directChannel(human, agentProfileHandle(agent.id)),
      permissions: ["read", "post", "react"] as const,
    };
  }
  const agent = await activeAgentProfile(profile);
  return agent
    ? {
        agent,
        path: `${channel()}/`,
        permissions: ["read", "post", "react", "label"] as const,
      }
    : null;
};
