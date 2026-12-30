import { observePublication } from "@/chatjs/plugins/research-reports/publication";
import { defineState } from "eve/context";
import { defineHook } from "eve/hooks";
import { publishBoardAnswer } from "@/agent/lib/board/publish-answer";
import { publishBoardReport, reportDestination } from "./report";

type Destination = NonNullable<ReturnType<typeof reportDestination>>;
const pending = defineState<(Destination & { callId: string })[]>(
  "board.report-calls",
  () => []
);

export default defineHook({
  events: {
    "call.requested"({ data }, { session }) {
      if (
        data.capability.kind !== "tool" ||
        data.capability.name !== "deepResearch"
      ) {
        return;
      }
      const destination = reportDestination(session);
      if (
        !destination ||
        pending.get().some((entry) => entry.callId === data.callId)
      ) {
        return;
      }
      pending.update((entries) => [
        ...entries,
        { ...destination, callId: data.callId },
      ]);
    },
    async "call.settled"({ data }, ctx) {
      const destination = pending
        .get()
        .find((entry) => entry.callId === data.callId);
      if (!destination) {
        return;
      }
      try {
        await observePublication(
          data.callId,
          publishBoardReport(
            {
              destination,
              session: ctx.session,
              callId: data.callId,
              outcome: data.outcome,
              output: data.output,
              getSandbox: async () => await ctx.getSandbox(),
            },
            publishBoardAnswer
          )
        );
      } finally {
        pending.update((entries) =>
          entries.filter((entry) => entry.callId !== data.callId)
        );
      }
    },
  },
});
