import { isNamedAgent } from "./agent-profile.ts";

export const directPrefix = "direct/";
const humanProfile = /^m-[a-z0-9-]+-[a-f0-9]{16}$/u;
const scopedProfile =
  /^dm-(?<agentKey>[a-z0-9]{14})-(?<humanKey>[a-f0-9]{14})$/u;
export const directChannel = (human: string, agent: string) =>
  `${directPrefix}${human}/${agent}`;
export const directAgentProfile = (human: string, agent: string) =>
  `dm-${agent.slice(-14)}-${human.slice(-14)}`;
export const parseDirectChannel = (path: string) => {
  const [root, human, agent, extra] = path.split("/");
  return root === "direct" &&
    human !== undefined &&
    humanProfile.test(human) &&
    agent !== undefined &&
    isNamedAgent(agent) &&
    extra === undefined
    ? { human, agent }
    : null;
};
export const parseDirectAgentProfile = (profile: string) => {
  const match = scopedProfile.exec(profile)?.groups;
  return match ? { humanKey: match.humanKey, agentKey: match.agentKey } : null;
};
export const isDirectChannel = (path: string | undefined) =>
  path !== undefined && parseDirectChannel(path) !== null;
