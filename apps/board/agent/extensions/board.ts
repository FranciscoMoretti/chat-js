import boardExtension from "@eve/board";
import { getCurrentAuth } from "eve/context";
import { boardAgentAccess } from "../../lib/board/agent-access";
import { boardCaller } from "../lib/board/session";
import { authorizeBoardTool } from "../lib/board/tools";

export default boardExtension({
  ...boardAgentAccess(() => {
    const scope = boardCaller(getCurrentAuth() ?? null);
    return scope?.kind === "agent" ? scope : null;
  }),
  profile: null,
  authorize: () => false,
  authorizeClaim: () => false,
  authorizeChannels: () => false,
  authorizeTool: authorizeBoardTool,
});
