import type { HookContext } from "eve/hooks";
import { defineHook } from "eve/hooks";
import { ingestEveActivity } from "../../lib/eve/activity";
import { isAccountSession } from "../../lib/eve/session-identity";

export default defineHook({
  events: {
    "*": async (
      event: Parameters<typeof ingestEveActivity>[2],
      { session, now }: Pick<HookContext, "session" | "now">
    ) => {
      if (!isAccountSession(session)) {
        return;
      }
      const ownerId = session.auth.initiator?.principalId;
      if (typeof ownerId === "string" && ownerId !== "") {
        await ingestEveActivity(ownerId, session.id, event, now);
      }
    },
  },
});
