// App-owned bindings for the native Board extension mounted by an installed plugin.
export { channel } from "../../lib/project.ts";
export { boardPrincipalId } from "../../lib/local-board.ts";
export {
  nativeAgentsEnabled,
  nativeAgentBoardUrl,
  nativeAgentWakePath,
} from "../../lib/workspace/native-agents.ts";
export {
  listAgentProfiles,
  nativeAuthorActive,
} from "../../lib/workspace/agent-profiles.ts";
export { nativeTargets } from "../../lib/workspace/native-agent-routing.ts";
export { legacyId } from "../../lib/workspace/policy.ts";
export {
  nativeProfile,
  isNativeSettlement,
} from "../../agent/lib/native-profile.ts";

export { nativeAgentGrant } from "../../lib/workspace/native-agent-grants.ts";
export { directPrefix } from "../../lib/workspace/direct.ts";
