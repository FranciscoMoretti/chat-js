import { isAccountSession } from "@/lib/eve/session-identity";
import type { HookContext } from "eve/hooks";
import { defineHook } from "eve/hooks";

import { z } from "zod";
import { projectInstructions } from "./instructions-state";
import { sendAccountActivity } from "@/lib/eve/activity";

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
      const content = z
        .string()
        .nullable()
        .parse(
          await sendAccountActivity(
            context.session,
            "projects",
            "instructions",
            AbortSignal.timeout(conversationScopeTimeoutMilliseconds)
          )
        );
      projectInstructions.update(() => ({ content }));
    },
  },
});
