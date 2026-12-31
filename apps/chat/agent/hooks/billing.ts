import { ingestSessionUsage } from "../../lib/eve/worker-billing";
import { accountOwner, isAccountSession } from "../../lib/eve/session-identity";
import type { HookContext } from "eve/hooks";
import { defineHook } from "eve/hooks";

import type { SessionEvent } from "eve/client";

export default defineHook({
  events: {
    "*": async (
      event: SessionEvent,
      { session }: Pick<HookContext, "session">
    ) => {
      if (!isAccountSession(session)) {
        return;
      }
      const ownerId = accountOwner(session);
      if (typeof ownerId !== "string" || ownerId === "") {
        throw new Error("Eve billing requires an authenticated owner.");
      }
      await ingestSessionUsage(ownerId, session, event);
    },
  },
});
