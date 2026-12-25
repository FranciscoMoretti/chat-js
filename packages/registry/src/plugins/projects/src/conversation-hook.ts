import { isAccountSession } from "@/lib/eve/session-identity";
import type { HookContext } from "eve/hooks";
import { defineHook } from "eve/hooks";

import { getEveConversationProject } from "./database/project-queries";
import { projectInstructions } from "./instructions-state";
import { resolveAccountBranch } from "@/lib/eve/account-branch";

const conversationScopeTimeoutMilliseconds = 10_000;

export default defineHook({
  events: {
    "turn.started": async (
      _event: unknown,
      context: Readonly<{
        session: Readonly<
          Pick<HookContext["session"], "id" | "auth" | "parent">
        >;
      }>
    ) => {
      if (!isAccountSession(context.session)) {
        return;
      }
      projectInstructions.update(() => ({ content: null }));
      const scope = await resolveAccountBranch(
        context.session,
        AbortSignal.timeout(conversationScopeTimeoutMilliseconds)
      );
      const project = await getEveConversationProject(
        scope.ownerId,
        scope.branchId
      );
      projectInstructions.update(() => ({
        content: project?.instructions ?? null,
      }));
    },
  },
});
