import { workspaceUrl } from "@/lib/workspace/url";
import { mentionedActors } from "@vercel/board/schemas";
import { z } from "zod";
import type { ComponentProps } from "react";
import type { BoardLiveEvents } from "@/integrations/board/slots";

type Events = ComponentProps<typeof BoardLiveEvents>;

export const notificationKey = (userId: string) =>
  `board.notifications.enabled:${userId}`;

export const deviceNotificationsEnabled = (userId: string) => {
  try {
    return (
      "Notification" in window &&
      Notification.permission === "granted" &&
      localStorage.getItem(notificationKey(userId)) === "true"
    );
  } catch {
    return false;
  }
};

const eventSchema = z.object({
  cursor: z.string().min(1),
  type: z.enum(["message.posted", "task.created", "task.assigned"]),
  payload: z.object({
    by: z.object({ actor: z.string() }),
    for: z.string().nullish(),
  }),
  message: z.object({
    id: z.string(),
    channel: z.string(),
    text: z.string(),
    re: z.string().nullable(),
  }),
});

type BoardEvent = z.infer<typeof eventSchema>;
type Preferences = z.infer<typeof settings>["profile"]["notifications"];

const titles = {
  mentions: "You were mentioned",
  replies: "Thread reply",
  tasks: "Task assigned to you",
} satisfies Record<keyof Preferences, string>;

// A mention in a thread is a single event, even for a participant.
export const notificationTopic = (
  event: BoardEvent,
  actor: string
): keyof Preferences | null => {
  if (event.payload.by.actor === actor) {
    return null;
  }
  if (event.type !== "message.posted") {
    return event.payload.for === actor ? "tasks" : null;
  }
  if (mentionedActors(event.message.text).includes(actor)) {
    return "mentions";
  }
  return event.message.re === null ? null : "replies";
};

const settings = z.object({
  profile: z.object({
    userId: z.string(),
    notifications: z.object({
      mentions: z.boolean(),
      replies: z.boolean(),
      tasks: z.boolean(),
    }),
  }),
});
const recent = z.array(z.string());
const recentLimit = 100;
// One small ledger shared across tabs covers re-delivery after an SSE reconnect.
export const recordNotice = (stored: string | null, cursor: string) => {
  const seen = recent.safeParse(JSON.parse(stored ?? "[]")).data ?? [];
  return seen.includes(cursor)
    ? null
    : JSON.stringify([cursor, ...seen].slice(0, recentLimit));
};
const deliver = (
  event: BoardEvent,
  userId: string,
  workspaceId: string,
  title: string,
  messageHref: Events["messageHref"]
) => {
  if (document.hasFocus() || !deviceNotificationsEnabled(userId)) {
    return;
  }
  const key = `board.notifications.recent:${userId}:${workspaceId}`;
  const next = recordNotice(localStorage.getItem(key), event.cursor);
  if (next === null) {
    return;
  }
  // Keep content off lock screens and channel names out of local storage.
  const notification = new Notification(title, {
    tag: `${key}:${event.cursor}`,
  });
  localStorage.setItem(key, next);
  notification.addEventListener("click", () => {
    notification.close();
    window.focus();
    window.location.assign(messageHref(event.message));
  });
};

export const notifyBoardEvent = async (
  data: string,
  {
    userId,
    workspaceId,
    actor,
    loadThread,
    messageHref,
  }: Omit<Events, "subscribe">,
  signal: AbortSignal
) => {
  if (document.hasFocus() || !deviceNotificationsEnabled(userId)) {
    return;
  }
  try {
    const event = eventSchema.safeParse(JSON.parse(data)).data;
    if (!event) {
      return;
    }
    const topic = notificationTopic(event, actor);
    if (topic === null) {
      return;
    }
    // A live connection may outlast a settings change, sign-out or revocation.
    const response = await fetch(workspaceUrl("/api/workspace"), {
      signal,
      cache: "no-store",
    });
    if (!response.ok) {
      return;
    }
    const { profile } = settings.parse(await response.json());
    if (profile.userId !== userId || !profile.notifications[topic]) {
      return;
    }
    const { message } = event;
    if (topic === "replies" && message.re !== null) {
      const thread = await loadThread(message.re, signal);
      if (
        thread.message.by.actor !== actor &&
        !thread.replies.some(
          (reply) => reply.by.actor === actor && !reply.deleted
        )
      ) {
        return;
      }
    }
    const send = () => {
      if (!signal.aborted) {
        deliver(event, userId, workspaceId, titles[topic], messageHref);
      }
    };
    if ("locks" in navigator) {
      await navigator.locks.request(notificationKey(userId), { signal }, send);
    } else {
      send();
    }
  } catch {
    // Missing storage, revoked permissions and closed sessions suppress alerts.
  }
};
