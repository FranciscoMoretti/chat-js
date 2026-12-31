import type { BoardToolAuthorize } from "@eve/board/channel";
import { boardCaller } from "./session";
import { canSettle } from "../../../lib/board/agent-access";

// Never offer deployment-wide discovery, channel administration or watch
// mutation to the model. Direct answers have one publisher, including files.
export const authorizeBoardTool: BoardToolAuthorize = async ({
  auth,
  channel,
  tool,
}) => {
  // EVE's extension callback has the channel but no session parent.
  if (channel.kind === "subagent") {
    return false;
  }
  const scope = boardCaller(auth, channel);
  if (scope?.kind === "agent") {
    // @eve/board supplies its local tool name before EVE namespaces it.
    return await canSettle(scope, `board__${tool}`);
  }
  if (
    scope?.kind !== "team" ||
    (tool === "reply" && auth?.attributes.boardDirect === "1")
  ) {
    return false;
  }
  return [
    "reply",
    "read",
    "react",
    "label",
    "note",
    "download",
    "schedules",
  ].includes(tool)
    ? { thread: scope.thread }
    : false;
};
