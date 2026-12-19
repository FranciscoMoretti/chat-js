import { defineState } from "eve/context";
import { defineHook } from "eve/hooks";
import { start } from "eve/workflow/api";
import { publishBoardAnswer } from "./publish-answer";
import { boardReport, reportDestination } from "./report";

type Destination = NonNullable<ReturnType<typeof reportDestination>>;
const pending = defineState<(Destination & { callId: string })[]>(
  "board.report-calls",
  () => []
);

export const reportHook = (producers: readonly string[]) =>
  defineHook({
    events: {
      "call.requested"({ data }, { session }) {
        if (
          data.capability.kind !== "tool" ||
          !producers.includes(data.capability.name)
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
          const answer = await boardReport({
            destination,
            session: ctx.session,
            callId: data.callId,
            outcome: data.outcome,
            output: data.output,
            getSandbox: async () => await ctx.getSandbox(),
          });
          if (answer) {
            await start(publishBoardAnswer, [answer]);
          }
        } catch {
          // A report is an optional additional reply. Failing this hook would
          // fail the whole turn, including the agent's regular answer.
          console.warn("[factory] Could not queue the Board report.", {
            callId: data.callId,
          });
        } finally {
          pending.update((entries) =>
            entries.filter((entry) => entry.callId !== data.callId)
          );
        }
      },
    },
  });
