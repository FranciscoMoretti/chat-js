import type { ApprovalPolicy } from "eve/tools/approval";
import { boardSession } from "./session";
import { canSettle } from "../../../lib/board/agent-access";

export const allowBoardTool = async (ctx: Parameters<ApprovalPolicy>[0]) => {
  const scope = boardSession(ctx.session);
  if (!scope) {
    return true;
  }
  // A subagent copies its parent's sandbox. The grant belongs to this thread.
  if (ctx.toolName === "agent") {
    return false;
  }
  return (
    scope.kind === "team" ||
    (scope.kind === "agent" && (await canSettle(scope, ctx.toolName)))
  );
};
