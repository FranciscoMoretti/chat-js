import { billing } from "../../integrations/billing";
import { ingestSessionUsage } from "../../lib/eve/usage";
import { isAccountSession } from "../../lib/eve/session-identity";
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
      if (billing.debit === undefined) {
        return;
      }
      const ownerId = session.auth.initiator?.principalId;
      if (typeof ownerId !== "string" || ownerId === "") {
        throw new Error("Eve billing requires an authenticated owner.");
      }
      await ingestSessionUsage(ownerId, session, event);
    },
  },
});
