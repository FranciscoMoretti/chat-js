import { authenticatedBoardThread } from "../lib/board";
import { defineState } from "eve/context";
import { defineHook } from "eve/hooks";
import { factoryClient } from "../lib/board-client";
import { publishBoardResearch } from "../lib/research-report";
import { agentBoard } from "../lib/vb-tool";

const destinations = defineState<{ callId: string; thread: string }[]>(
  "factory.research-destinations",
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
      const thread = authenticatedBoardThread(session);
      if (
        thread &&
        !destinations.get().some((entry) => entry.callId === data.callId)
      ) {
        destinations.update((entries) => [
          ...entries,
          { callId: data.callId, thread },
        ]);
      }
    },
    async "call.settled"({ data }, ctx) {
      const destination = destinations
        .get()
        .find((entry) => entry.callId === data.callId);
      if (!destination) {
        return;
      }
      if (data.outcome === "completed") {
        await publishBoardResearch({
          output: data.output,
          sessionId: ctx.session.id,
          callId: data.callId,
          thread: destination.thread,
          getSandbox: () => ctx.getSandbox(),
          reply: (thread, message) =>
            agentBoard(factoryClient).reply(thread, message),
        });
      }
      destinations.update((entries) =>
        entries.filter((entry) => entry.callId !== data.callId)
      );
    },
  },
});
