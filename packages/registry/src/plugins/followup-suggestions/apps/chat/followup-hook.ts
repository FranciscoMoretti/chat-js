import { sendAccountActivity } from "@/lib/eve/activity";
import { isAccountSession } from "@/lib/eve/session-identity";
import type { FollowupContext } from "./followup-context";
import type { HookContext } from "eve/hooks";
import { defineHook } from "eve/hooks";
import { defineState } from "eve/context";

import { followupContext } from "./followup-context";

const context = defineState<FollowupContext>(
  "chatjs.followups.context",
  () => ({ assistant: "", user: "" })
);

export default defineHook({
  events: {
    "content.completed": (event: Parameters<typeof followupContext>[1]) => {
      context.update((current: FollowupContext) =>
        followupContext(current, event)
      );
    },
    "delivery.consumed": (event: Parameters<typeof followupContext>[1]) => {
      context.update((current: FollowupContext) =>
        followupContext(current, event)
      );
    },
    "turn.settled": async (
      event: {
        readonly data: { readonly turnId: string; readonly outcome: string };
      },
      hookContext: {
        readonly session: Readonly<
          Pick<HookContext["session"], "parent" | "id" | "auth">
        >;
      }
    ) => {
      const { session } = hookContext;
      const { outcome, turnId } = event.data;
      if (
        outcome !== "completed" ||
        session.parent ||
        !isAccountSession(session)
      ) {
        return;
      }
      try {
        await sendAccountActivity(session, "followup-suggestions", {
          turnId,
          context: context.get(),
        });
      } catch (error) {
        // This optional projection must never fail or replay a completed answer.
        console.error("Follow-up activity unavailable", {
          sessionId: session.id,
          turnId,
          errorType: error instanceof Error ? error.name : "unknown",
        });
      }
    },
    "turn.started": (event: Parameters<typeof followupContext>[1]) => {
      context.update((current: FollowupContext) =>
        followupContext(current, event)
      );
    },
  },
});
