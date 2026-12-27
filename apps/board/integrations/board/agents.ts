// The Board owns actor identity and workspace authorization. The management UI uses its contracts.
export {
  agentChange,
  agentModelChoices,
  savedAgent,
} from "../../lib/workspace/agent-profile";
export type {
  AgentChange,
  SavedAgent,
} from "../../lib/workspace/agent-profile";
export { workspaceUrl } from "../../lib/workspace/url";

export type BoardAgentRequest = (
  resource: "" | "/models",
  init?: RequestInit
) => Promise<Response>;
