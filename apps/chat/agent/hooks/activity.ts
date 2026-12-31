import { defineHook } from "eve/hooks";
import type { HookContext } from "eve/hooks";
import { callChatApp } from "../../lib/eve/call-chat-app";
import { rootAccountOwner } from "../../lib/eve/session-identity";

/** Commit time, never progress arrival time, determines conversation activity. */
const recordActivity = async (
  _event: unknown,
  { session, now }: Pick<HookContext, "session" | "now">
) => {
  const ownerId = rootAccountOwner(session);
  if (ownerId !== null) {
    await callChatApp("activity", {
      kind: "conversation",
      ownerId,
      sessionId: session.id,
      at: now.toISOString(),
    });
  }
};

export default defineHook({
  events: {
    "delivery.consumed": recordActivity,
    "turn.settled": recordActivity,
  },
});
