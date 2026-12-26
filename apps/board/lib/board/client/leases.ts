import type { MessageView } from "@vercel/board";

export const currentMessage = (
  message: MessageView,
  now: number
): MessageView => {
  const { task } = message;
  return task?.state === "claimed" &&
    task.claim &&
    Date.parse(task.claim.until) <= now
    ? { ...message, task: { ...task, state: "ready", claim: null } }
    : message;
};
