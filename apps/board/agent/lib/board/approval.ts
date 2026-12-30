import type { ApprovalPolicy } from "eve/tools/approval";
import type { AgentDefinition } from "eve";
import { boardSession } from "./session";
import { canSettle } from "./profile";

// A Board restriction can deny a call. Only the project's own policy may approve one.
export const boardApproval =
  ({ approval }: AgentDefinition): ApprovalPolicy =>
  async (ctx) => {
    const scope = boardSession(ctx.session);
    if (!scope || scope.kind === "team") {
      return await approval?.(ctx);
    }
    if (scope.kind === "agent" && (await canSettle(scope, ctx.toolName))) {
      return await approval?.(ctx);
    }
    return "denied";
  };
