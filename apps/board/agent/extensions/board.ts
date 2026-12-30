import boardExtension from "@eve/board";
import {
  nativeAgentBoardUrl,
  nativeAgentsEnabled,
  nativeAgentWakePath,
} from "../../lib/workspace/native-agents";
import { nativeAgentGrant } from "../../lib/workspace/native-agent-grants";
import { resolveBoardMatch } from "../../lib/workspace/native-agent-routing";
import { directPrefix } from "../../lib/workspace/direct";
import { AGENT_CAN } from "../lib/board/vb-tool";
import { authorizeBoardTool } from "../lib/board/tools";

export default boardExtension({
  url: nativeAgentBoardUrl(),
  route: nativeAgentWakePath,
  profile: null,
  can: { ...AGENT_CAN, [directPrefix]: ["read", "post", "react"] },
  authorize: () => false,
  authorizeClaim: () => false,
  authorizeChannels: () => false,
  authorizeTool: authorizeBoardTool,
  multiTenant: {
    resolve: resolveBoardMatch,
    session: async ({ profile }) => {
      if (!nativeAgentsEnabled()) {
        return null;
      }
      const grant = await nativeAgentGrant(profile);
      return grant
        ? { profile, can: { [grant.path]: grant.permissions } }
        : null;
    },
  },
});
