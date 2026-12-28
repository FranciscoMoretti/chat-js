import type { MessageView, WatcherContext } from "@vercel/board";
import { mentionedActors } from "@vercel/board/schemas";
import { isNamedAgent } from "../workspace/agent-profile.ts";
import {
  activeAgentProfile,
  nativeAuthorActive,
} from "../workspace/agent-profiles.ts";
import { canContinueAssignedTask } from "../workspace/native-agent-routing.ts";
import { boardPrincipalId } from "../local-board.ts";

const named = (actor: string) =>
  actor.startsWith(`${boardPrincipalId}+`) &&
  isNamedAgent(actor.split("+").at(-1) ?? "");
export const namedAgentThread = async (
  board: WatcherContext["board"],
  message: MessageView,
  thread: string
) => {
  if (named(message.by.actor)) {
    return true;
  }
  if (message.by.principal !== boardPrincipalId) {
    return false;
  }
  if (mentionedActors(message.text).some(named)) {
    return await nativeAuthorActive(message.by.profile);
  }
  const { message: root } = await board.thread(thread, { limit: 1 });
  const assignee = root.task?.for;
  if (
    assignee === null ||
    assignee === undefined ||
    !named(assignee) ||
    !(await nativeAuthorActive(message.by.profile))
  ) {
    return false;
  }
  // Pending named work remains with Board even if its agent is paused. Once
  // work has started or settled, the legacy watcher may handle an unavailable
  // assignee's conversation.
  return (
    message.re === null ||
    !canContinueAssignedTask(root.task) ||
    (await activeAgentProfile(assignee.split("+").at(-1) ?? "")) !== null
  );
};
