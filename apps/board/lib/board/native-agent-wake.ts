import type { MessageView, WatcherContext } from "@vercel/board";
import { mentionedActors } from "@vercel/board/schemas";
import { isNamedAgent } from "../workspace/agent-profile.ts";

export const namedAgentThread = async (
  board: WatcherContext["board"],
  message: MessageView,
  thread: string,
  principal: string,
  cursor: string
) => {
  const named = (actor: string) =>
    actor.startsWith(`${principal}+`) &&
    isNamedAgent(actor.split("+").at(-1) ?? "");
  if (named(message.by.actor)) {
    return true;
  }
  if (message.by.principal !== principal) {
    return false;
  }
  if (mentionedActors(message.text).some(named)) {
    return true;
  }
  // A new task appends message.posted and task.created together. The thread
  // projection can still be at the first event when the ambient watcher runs.
  if (message.re === null) {
    const { events } = await board.poll({ after: cursor, re: thread, wait: 0 });
    if (
      events.some(
        (event) =>
          event.type === "task.created" &&
          event.message?.id === thread &&
          typeof event.payload.for === "string" &&
          named(event.payload.for)
      )
    ) {
      return true;
    }
  }
  const { message: root } = await board.thread(thread, { limit: 1 });
  const assignee = root.task?.for;
  // Revocation must never transfer the work to the more privileged team agent.
  return typeof assignee === "string" && named(assignee);
};
