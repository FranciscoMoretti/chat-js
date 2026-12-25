import { observePublication } from "@/chatjs/plugins/research-reports/publication";
import { defineState } from "eve/context";
import { defineHook } from "eve/hooks";
import { currentAccountOwner } from "@/lib/eve/session-identity";
import { publishResearchReport } from "./delivery";

const pending = defineState<
  { ownerId: string; sessionId: string; callId: string }[]
>("research-reports.calls", () => []);
export default defineHook({
  events: {
    "call.requested"({ data }, { session }) {
      const ownerId = currentAccountOwner(session);
      if (
        ownerId === null ||
        data.capability.kind !== "tool" ||
        data.capability.name !== "deepResearch" ||
        pending.get().some((entry) => entry.callId === data.callId)
      ) {
        return;
      }
      pending.update((entries) => [
        ...entries,
        { ownerId, sessionId: session.id, callId: data.callId },
      ]);
    },
    async "call.settled"({ data }, ctx) {
      const call = pending.get().find((entry) => entry.callId === data.callId);
      if (!call) {
        return;
      }
      try {
        await observePublication(
          data.callId,
          publishResearchReport({
            ...call,
            session: ctx.session,
            outcome: data.outcome,
            output: data.output,
            getSandbox: async () => await ctx.getSandbox(),
          })
        );
      } finally {
        pending.update((entries) =>
          entries.filter((entry) => entry.callId !== data.callId)
        );
      }
    },
  },
});
