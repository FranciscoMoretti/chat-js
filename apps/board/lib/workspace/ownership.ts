import type { ScheduleView, TaskView, ThreadView } from "@vercel/board";
import type { BoardAccess } from "./access";
import { memberActor, requestBoard } from "./board";

// Every workspace account is a profile of one deployment principal. Backends
// can differ on profile enforcement, so check the exact actor before forwarding.
// Board still validates revisions, assignment, claim tokens and epochs atomically.
const mayChangeTask = (actor: string, task: TaskView, action: string) => {
  switch (action) {
    case "claim": {
      return task.for === null || task.for === actor;
    }
    case "block": {
      return (task.claim?.actor ?? task.by) === actor;
    }
    case "complete":
    case "fail":
    case "release":
    case "renew": {
      return task.claim?.actor === actor;
    }
    case "assign":
    case "cancel":
    case "needs":
    case "reopen":
    case "unblock": {
      return task.by === actor;
    }
    default: {
      return false;
    }
  }
};

export const mayChangeBoardItem = async (
  member: BoardAccess,
  path: string,
  signal: AbortSignal
) => {
  const match =
    /^\/(?<kind>messages|tasks|schedules)\/(?<id>[^/]+)\/(?<action>[^/]+)$/u.exec(
      path
    )?.groups;
  if (!match) {
    return true;
  }
  const { kind, id, action } = match;
  if (kind === "messages" && action === "reactions") {
    return true;
  }
  const actor = await memberActor(member);
  if (kind === "schedules") {
    const schedules = await requestBoard(
      member,
      `/schedules?by=${encodeURIComponent(actor)}`,
      { signal }
    );
    if (!schedules.ok) {
      return false;
    }
    // The SDK returns the board's pending schedules for the requested actor.
    // oxlint-disable-next-line typescript/no-unsafe-assignment
    const page: { schedules: ScheduleView[] } = await schedules.json();
    return page.schedules.some(
      (item) => item.id === id && item.by.actor === actor
    );
  }
  const response = await requestBoard(member, `/messages/${id}`, { signal });
  if (!response.ok) {
    return false;
  }
  // Reading a reply ID returns its thread, with the root in message.
  // oxlint-disable-next-line typescript/no-unsafe-assignment
  const thread: ThreadView = await response.json();
  if (kind === "tasks") {
    return (
      thread.message.id === id &&
      !!thread.message.task &&
      mayChangeTask(actor, thread.message.task, action)
    );
  }
  const item =
    thread.message.id === id
      ? thread.message
      : thread.replies.find((reply) => reply.id === id);
  return item?.by.actor === actor;
};
